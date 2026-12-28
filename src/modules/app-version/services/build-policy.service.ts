import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { CLIENT_PLATFORMS, type ClientPlatform } from '../../../common/client-info/client-info';
import type { CompatManifest } from '../compat/compat-manifest';
import type { UpdateRequest } from '../desktop/request-origin';
import type { UpdateBuildPolicyDto } from '../dto/build-policy.dto';
import type { DesktopPackageResponseDto } from '../dto/desktop-package.dto';
import { AppVersionErrorCode, appVersionErrorBody } from '../types/app-version-error-codes';
import { UpdateRequiredException } from '../types/update-required.exception';
import {
  AppVersionStateStore,
  type BuildPolicy,
  type BuildPolicyValues,
} from './app-version-state.store';
import { DesktopPackageService } from './desktop-package.service';

/**
 * Part B Step 2 Rev 2 §3B: the enforced frontend build match.
 *
 * One policy per platform (public.app_build_policy). While a platform's
 * `enforce` is true, a login or refresh from that platform must send
 * X-App-Build equal to `expectedBuild`, else 426 UPDATE_REQUIRED. A missing or
 * unreadable build header counts as a mismatch. A newer build is a mismatch
 * too (exact match). Platforms are independent.
 *
 * The policies sit in memory: loaded at startup, re-read every
 * STATE_REFRESH_INTERVAL_MS, and replaced at once when this process's admin API
 * changes one. There is no DB read per request. If the table cannot be read,
 * the last good copy stands (empty before the first read = nothing enforced):
 * a failure here never blocks a login.
 */
@Injectable()
export class BuildPolicyService {
  private readonly logger = new Logger(BuildPolicyService.name);
  private policies = new Map<ClientPlatform, BuildPolicy>();
  private readFailed = false;
  private inFlight: Promise<void> | null = null;
  /** Raised by every local write; a read that started before one is dropped. */
  private generation = 0;

  constructor(
    private readonly store: AppVersionStateStore,
    // Optional so the specs that build this service by hand keep working: without it a
    // 426 carries only the policy's own downloadUrl.
    @Optional() private readonly desktopPackage?: DesktopPackageService,
  ) {}

  async reload(): Promise<void> {
    this.inFlight ??= this.read().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** All three platforms; a platform with no live row reads as not enforced. */
  list(): BuildPolicy[] {
    return CLIENT_PLATFORMS.map((platform) => this.policies.get(platform) ?? noPolicy(platform));
  }

  get(platform: ClientPlatform): BuildPolicy | null {
    return this.policies.get(platform) ?? null;
  }

  /**
   * §5.2. `platform` null (the client named none, by header, login body or
   * token) means no policy applies. Throws UpdateRequiredException (426).
   * `request` lets a desktop 426 name this server's own download address.
   */
  assertClientBuild(
    platform: ClientPlatform | null,
    clientBuild: number | null,
    request: UpdateRequest | null = null,
  ): void {
    if (platform === null) {
      return;
    }
    const policy = this.policies.get(platform);
    if (!policy || !policy.enforce || policy.expectedBuild === null) {
      return;
    }
    if (clientBuild === policy.expectedBuild) {
      return;
    }
    throw new UpdateRequiredException({
      platform,
      clientBuild,
      expectedBuild: policy.expectedBuild,
      message: policy.message,
      ...this.downloadOf(policy, policy.expectedBuild, request),
    });
  }

  /** At start, once the policies are loaded: get the expected desktop zip ready, in the background. */
  prepareDesktopPackage(): void {
    const policy = this.get('desktop');
    if (policy && policy.expectedBuild !== null) {
      // With a link of its own the policy does not depend on the zip.
      const enforced = policy.enforce && !policy.downloadUrl;
      this.desktopPackage?.prepareInBackground(policy.expectedBuild, enforced);
    }
  }

  /** GET desktop/package: the download a 426 would name, for a caller that is not logging in. */
  desktopDownload(request: UpdateRequest): DesktopPackageResponseDto {
    const policy = this.get('desktop') ?? noPolicy('desktop');
    const { expectedBuild, enforce } = policy;
    const download =
      expectedBuild === null ? NO_DOWNLOAD : this.downloadOf(policy, expectedBuild, request);
    return { expectedBuild, enforce, ready: download.downloadUrl !== null, ...download };
  }

  /**
   * A link set by an admin or the manifest wins (its file is not ours: no
   * sha256 or size). Else a Windows till gets this server's own zip when it is
   * ready; when it is not, asking for it here starts the preparation and the
   * answer has no link yet.
   */
  private downloadOf(policy: BuildPolicy, build: number, request: UpdateRequest | null): Download {
    if (policy.downloadUrl || policy.platform !== 'desktop' || !this.desktopPackage) {
      return { ...NO_DOWNLOAD, downloadUrl: policy.downloadUrl || null };
    }
    const zip = this.desktopPackage.ready(build, policy.enforce);
    const windows = !request?.deviceOs || request.deviceOs.toLowerCase().includes('windows');
    if (!zip || !request?.origin || !windows) {
      return NO_DOWNLOAD;
    }
    return {
      downloadUrl: this.desktopPackage.downloadUrl(request.origin, build),
      downloadSha256: zip.sha256,
      downloadSize: zip.size,
    };
  }

  /**
   * §5.4 PATCH: only the fields sent change. Step 4: switching `enforce` alone
   * keeps the row's source, so later backend updates still refresh its expected
   * build. Setting expectedBuild, message or downloadUrl by hand makes the row
   * 'manual': later backend updates leave it alone until useManifest.
   */
  async update(
    platform: ClientPlatform,
    dto: UpdateBuildPolicyDto,
    actor: string,
  ): Promise<BuildPolicy> {
    const handSet =
      dto.expectedBuild !== undefined || dto.message !== undefined || dto.downloadUrl !== undefined;
    const saved = await this.store.writePolicy(
      platform,
      handSet ? 'manual' : null,
      actor,
      (current) => {
        const base = current ?? noPolicy(platform);
        const next: BuildPolicyValues = {
          enforce: dto.enforce ?? base.enforce,
          expectedBuild: dto.expectedBuild === undefined ? base.expectedBuild : dto.expectedBuild,
          message: dto.message === undefined ? base.message : dto.message,
          downloadUrl: dto.downloadUrl === undefined ? base.downloadUrl : dto.downloadUrl,
        };
        assertBuildForEnforce(platform, next);
        return next;
      },
    );
    this.remember(saved);
    return saved;
  }

  /**
   * Hands a platform back to the bundled compat.json: its values (a value it
   * leaves null keeps the stored one, enforce included), source 'manifest'.
   */
  async useManifest(
    platform: ClientPlatform,
    manifest: CompatManifest | null,
    actor: string,
  ): Promise<BuildPolicy> {
    if (!manifest) {
      throw new ConflictException(
        appVersionErrorBody(
          'This server has no valid compat manifest (APP_BUILD + compat-manifest.json); ' +
            'set the policy by hand instead',
          'platform',
          AppVersionErrorCode.POLICY_NO_MANIFEST,
        ),
      );
    }
    const entry = manifest.clients[platform];
    const saved = await this.store.writePolicy(platform, 'manifest', actor, (current) => {
      const base = current ?? noPolicy(platform);
      const next: BuildPolicyValues = {
        enforce: entry.enforce ?? base.enforce,
        expectedBuild: entry.expectedBuild ?? base.expectedBuild,
        message: entry.message ?? base.message,
        downloadUrl: entry.downloadUrl ?? base.downloadUrl,
      };
      assertBuildForEnforce(platform, next);
      return next;
    });
    this.remember(saved);
    return saved;
  }

  private remember(policy: BuildPolicy): void {
    this.generation += 1;
    const next = new Map(this.policies);
    next.set(policy.platform, policy);
    this.policies = next;
  }

  private async read(): Promise<void> {
    const generation = this.generation;
    try {
      const rows = await this.store.readPolicies();
      if (generation !== this.generation) {
        // An admin change landed while this read was out: it may predate it.
        return;
      }
      this.policies = new Map(rows.map((row) => [row.platform, row]));
      if (this.readFailed) {
        this.readFailed = false;
        this.logger.log('Build policy: readable again');
      }
    } catch (error: unknown) {
      if (!this.readFailed) {
        this.readFailed = true;
        const message =
          error instanceof Error && error.message.trim() ? error.message.trim() : 'unknown error';
        this.logger.warn(
          `Build policy: could not read app_build_policy, keeping the last copy: ${message}`,
        );
      }
    }
  }
}

type Download = Pick<DesktopPackageResponseDto, 'downloadUrl' | 'downloadSha256' | 'downloadSize'>;

const NO_DOWNLOAD: Readonly<Download> = {
  downloadUrl: null,
  downloadSha256: null,
  downloadSize: null,
};

function assertBuildForEnforce(platform: ClientPlatform, next: BuildPolicyValues): void {
  if (next.enforce && next.expectedBuild === null) {
    throw new BadRequestException(
      appVersionErrorBody(
        `${platform}: enforce = true needs an expectedBuild`,
        'expectedBuild',
        AppVersionErrorCode.POLICY_BUILD_REQUIRED,
      ),
    );
  }
}

function noPolicy(platform: ClientPlatform): BuildPolicy {
  return {
    platform,
    enforce: false,
    expectedBuild: null,
    message: null,
    downloadUrl: null,
    source: 'manifest',
    changedOn: null,
    changedBy: null,
  };
}
