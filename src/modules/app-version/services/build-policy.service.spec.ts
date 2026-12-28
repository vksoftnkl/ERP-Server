import { BadRequestException, ConflictException, HttpException, Logger } from '@nestjs/common';
import type { CompatManifest } from '../compat/compat-manifest';
import type {
  AppVersionStateStore,
  BuildPolicy,
  BuildPolicyValues,
} from './app-version-state.store';
import { BuildPolicyService } from './build-policy.service';
import type { DesktopPackageService } from './desktop-package.service';

const policy = (overrides: Partial<BuildPolicy>): BuildPolicy => ({
  platform: 'desktop',
  enforce: true,
  expectedBuild: 12,
  message: null,
  downloadUrl: null,
  source: 'manifest',
  changedOn: null,
  changedBy: null,
  ...overrides,
});

describe('BuildPolicyService (Part B Step 2 Rev 2)', () => {
  let store: { readPolicies: jest.Mock; writePolicy: jest.Mock };
  let service: BuildPolicyService;
  let stored: Map<string, BuildPolicy>;

  beforeEach(() => {
    stored = new Map();
    store = {
      readPolicies: jest.fn(async () => [...stored.values()]),
      // Runs `change` the way the real store does, then "saves" the result.
      writePolicy: jest.fn(
        async (
          platform: BuildPolicy['platform'],
          source: BuildPolicy['source'] | null,
          actor: string,
          change: (current: BuildPolicy | null) => BuildPolicyValues,
        ) => {
          const current = stored.get(platform) ?? null;
          const saved = policy({
            ...change(current),
            platform,
            // null = keep the row's source (Step 4: an enforce-only change)
            source: source ?? current?.source ?? 'manifest',
            changedBy: actor,
          });
          stored.set(platform, saved);
          return saved;
        },
      ),
    };
    service = new BuildPolicyService(store as unknown as AppVersionStateStore);
  });

  const load = async (...rows: BuildPolicy[]) => {
    rows.forEach((row) => stored.set(row.platform, row));
    await service.reload();
  };
  const outcome = (platform: BuildPolicy['platform'] | null, build: number | null) => {
    try {
      service.assertClientBuild(platform, build);
      return 'ok';
    } catch (error: unknown) {
      return error instanceof HttpException ? error.getStatus() : 'other';
    }
  };

  it('nothing loaded, no row, or enforce false: every build passes', async () => {
    expect(outcome('desktop', null)).toBe('ok');
    await load(policy({ enforce: false }));
    expect(outcome('desktop', 3)).toBe('ok');
    expect(outcome('desktop', null)).toBe('ok');
    expect(outcome('web', null)).toBe('ok');
  });

  it('enforced: only the exact build passes; missing, older and newer are 426', async () => {
    await load(policy({}));
    expect(outcome('desktop', 12)).toBe('ok');
    expect(outcome('desktop', 10)).toBe(426);
    expect(outcome('desktop', 13)).toBe(426);
    expect(outcome('desktop', null)).toBe(426);
    // other platforms and an unknown platform are not touched
    expect(outcome('web', 1)).toBe('ok');
    expect(outcome(null, null)).toBe('ok');
  });

  it('lists all three platforms, defaults for a missing row', async () => {
    await load(policy({}));
    expect(service.list().map((row) => [row.platform, row.enforce, row.expectedBuild])).toEqual([
      ['web', false, null],
      ['desktop', true, 12],
      ['mobile', false, null],
    ]);
  });

  it('PATCH changes only the fields sent and applies at once; enforce alone keeps the source (Step 4)', async () => {
    await load(policy({ message: 'keep me' }));
    const saved = await service.update('desktop', { enforce: false }, 'user-1');
    expect(saved).toMatchObject({
      enforce: false,
      expectedBuild: 12,
      message: 'keep me',
      // still the manifest's: later backend updates keep refreshing its build
      source: 'manifest',
      changedBy: 'user-1',
    });
    // the emergency switch works without waiting for a reload
    expect(outcome('desktop', 10)).toBe('ok');
    await service.update('desktop', { message: null, expectedBuild: 15, enforce: true }, 'user-1');
    // a hand-set build / message / link makes the row manual
    expect(service.get('desktop')).toMatchObject({
      message: null,
      expectedBuild: 15,
      source: 'manual',
    });
    expect(outcome('desktop', 15)).toBe('ok');
  });

  it('refuses enforce = true with no expected build (400 APP_POLICY_BUILD_REQUIRED)', async () => {
    await expect(service.update('web', { enforce: true }, 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await load(policy({}));
    await expect(
      service.update('desktop', { expectedBuild: null }, 'user-1'),
    ).rejects.toMatchObject({
      response: { errors: [{ code: 'APP_POLICY_BUILD_REQUIRED' }] },
    });
  });

  it('use-manifest writes the bundled values back as source manifest, keeps enforce it names none; no manifest is 409', async () => {
    await load(
      policy({ source: 'manual', enforce: true, expectedBuild: 12, downloadUrl: 'https://old' }),
    );
    const none = { expectedBuild: null, enforce: null, message: null, downloadUrl: null };
    const manifest = {
      path: '/c.json',
      backendBuild: 57,
      clients: {
        web: none,
        desktop: { expectedBuild: 20, enforce: null, message: 'Update', downloadUrl: null },
        mobile: { expectedBuild: 57, enforce: true, message: null, downloadUrl: null },
      },
    } as CompatManifest;
    await expect(service.useManifest('desktop', manifest, 'user-1')).resolves.toMatchObject({
      source: 'manifest',
      enforce: true, // the manifest named no switch: the stored one stays
      expectedBuild: 20,
      message: 'Update',
      downloadUrl: 'https://old', // the manifest named none: the stored one stays
    });
    // 2026-12-22: a switch the manifest does name is taken.
    await expect(service.useManifest('mobile', manifest, 'user-1')).resolves.toMatchObject({
      source: 'manifest',
      enforce: true,
      expectedBuild: 57,
    });
    await expect(service.useManifest('desktop', null, 'user-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('a failed read keeps the last copy and never throws', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await load(policy({}));
    store.readPolicies.mockRejectedValue(new Error('relation "app_build_policy" does not exist'));
    await expect(service.reload()).resolves.toBeUndefined();
    expect(outcome('desktop', 10)).toBe(426);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('a timed read that started before an admin change cannot undo it in memory', async () => {
    await load(policy({}));
    let release!: (rows: BuildPolicy[]) => void;
    store.readPolicies.mockImplementationOnce(
      () => new Promise<BuildPolicy[]>((resolve) => (release = resolve)),
    );
    const slowRead = service.reload(); // reads the old row (enforce true)...
    await service.update('desktop', { enforce: false }, 'user-1'); // ...the switch lands
    release([policy({})]); // ...then the stale answer arrives
    await slowRead;
    expect(outcome('desktop', 10)).toBe('ok');
  });

  describe('desktop download in the 426 and in GET desktop/package', () => {
    const ZIP = { build: 12, fileName: 'z.zip', sha256: 'ab'.repeat(32), size: 5 };
    const WINDOWS = { origin: 'https://shop:3000', deviceOs: 'Windows 11 23H2' };
    const LINK = 'https://shop:3000/api/v1/app-version/desktop/12/download';
    const NONE = { downloadUrl: null, downloadSha256: null, downloadSize: null };
    const READY = { downloadUrl: LINK, downloadSha256: ZIP.sha256, downloadSize: 5 };
    let desktop: { ready: jest.Mock; downloadUrl: jest.Mock; prepareInBackground: jest.Mock };

    beforeEach(() => {
      desktop = {
        ready: jest.fn().mockReturnValue(ZIP),
        downloadUrl: jest.fn(
          (origin: string, build: number) =>
            `${origin}/api/v1/app-version/desktop/${build}/download`,
        ),
        prepareInBackground: jest.fn(),
      };
      service = new BuildPolicyService(
        store as unknown as AppVersionStateStore,
        desktop as unknown as DesktopPackageService,
      );
    });
    const refusal = (
      platform: BuildPolicy['platform'],
      request?: Parameters<BuildPolicyService['assertClientBuild']>[2],
    ) => {
      try {
        service.assertClientBuild(platform, 10, request);
      } catch (error: unknown) {
        return (error as HttpException).getResponse();
      }
      throw new Error('no 426');
    };

    it('names the own zip for Windows, or when no OS was sent', async () => {
      await load(policy({}));
      expect(refusal('desktop', WINDOWS)).toMatchObject(READY);
      expect(refusal('desktop', { ...WINDOWS, deviceOs: null })).toMatchObject(READY);
      expect(service.desktopDownload(WINDOWS)).toEqual({
        expectedBuild: 12,
        enforce: true,
        ready: true,
        ...READY,
      });
    });

    it('no link for another OS, an unknown host, or a zip that is not ready', async () => {
      await load(policy({}));
      expect(refusal('desktop', { ...WINDOWS, deviceOs: 'Ubuntu 24.04' })).toMatchObject(NONE);
      expect(refusal('desktop', { ...WINDOWS, origin: null })).toMatchObject(NONE);
      expect(refusal('desktop')).toMatchObject(NONE);
      desktop.ready.mockReturnValue(null);
      expect(refusal('desktop', WINDOWS)).toMatchObject(NONE);
      expect(service.desktopDownload(WINDOWS)).toEqual({
        expectedBuild: 12,
        enforce: true,
        ready: false,
        ...NONE,
      });
      expect(desktop.ready).toHaveBeenLastCalledWith(12, true);
    });

    it("the policy's own link wins, with no sha256 or size", async () => {
      await load(policy({ downloadUrl: 'https://x/setup.exe' }));
      const link = { ...NONE, downloadUrl: 'https://x/setup.exe' };
      expect(refusal('desktop', WINDOWS)).toMatchObject(link);
      expect(service.desktopDownload(WINDOWS)).toMatchObject({ ready: true, ...link });
      expect(desktop.ready).not.toHaveBeenCalled();
    });

    it('web and mobile answers have no new field', async () => {
      await load(policy({ platform: 'web' }), policy({ platform: 'mobile' }));
      for (const platform of ['web', 'mobile'] as const) {
        const body = refusal(platform, WINDOWS);
        expect(body).toMatchObject({ downloadUrl: null });
        expect(body).not.toHaveProperty('downloadSha256');
        expect(body).not.toHaveProperty('downloadSize');
      }
      expect(desktop.ready).not.toHaveBeenCalled();
    });

    it('no policy or no expected build: nothing to download, not an error', async () => {
      const nothing = { expectedBuild: null, enforce: false, ready: false, ...NONE };
      expect(service.desktopDownload(WINDOWS)).toEqual(nothing);
      await load(policy({ enforce: false, expectedBuild: null }));
      expect(service.desktopDownload(WINDOWS)).toEqual(nothing);
      service.prepareDesktopPackage();
      expect(desktop.prepareInBackground).not.toHaveBeenCalled();
      await load(policy({}));
      service.prepareDesktopPackage();
      expect(desktop.prepareInBackground).toHaveBeenLastCalledWith(12, true);
      // nothing to warn about: nobody is refused, or the policy has its own link
      await load(policy({ enforce: false }));
      service.prepareDesktopPackage();
      expect(desktop.prepareInBackground).toHaveBeenLastCalledWith(12, false);
      await load(policy({ downloadUrl: 'https://x/setup.exe' }));
      service.prepareDesktopPackage();
      expect(desktop.prepareInBackground).toHaveBeenLastCalledWith(12, false);
    });
  });
});
