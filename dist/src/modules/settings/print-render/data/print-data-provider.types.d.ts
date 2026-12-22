import { RenderContext } from '../types/print-render-api.types';
export type PrintRow = Record<string, unknown>;
export interface ProviderRequest {
    readonly context: RenderContext;
    readonly params: Readonly<Record<string, unknown>>;
    readonly lang: string;
    readonly rowLimit: number;
    readonly versionId?: string | null;
}
export interface PrintDataProviderField {
    readonly name: string;
    readonly group: string;
    readonly label: string;
}
export interface PrintDataProvider {
    readonly code: string;
    readonly fields?: readonly PrintDataProviderField[];
    readonly label: string;
    readonly cardinality: 'one' | 'many';
    resolve(request: ProviderRequest): Promise<PrintRow[] | PrintRow>;
}
