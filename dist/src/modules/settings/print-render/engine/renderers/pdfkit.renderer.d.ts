import { OutputMode } from '../../definition/template-definition.schema';
import { FontRegistry } from '../fonts/font.registry';
import { LayoutPage, LayoutTree } from '../layout/layout-tree.types';
import { LabelRotate } from '../label/label-sheet';
import { BarcodeFactory } from './barcode.factory';
import { ImageCache } from './image.cache';
import { IRenderer, RenderOptions, RenderResult } from './renderer.types';
export interface LabelSheetCell {
    readonly translateXMm: number;
    readonly translateYMm: number;
    readonly rotate: LabelRotate;
    readonly label: LayoutPage;
}
export interface LabelSheetDocument {
    readonly pageWidthPt: number;
    readonly pageHeightPt: number;
    readonly dpi: number;
    readonly labelWidthMm: number;
    readonly labelHeightMm: number;
    readonly pages: readonly (readonly LabelSheetCell[])[];
    readonly warnings: readonly string[];
}
export declare class PdfKitRenderer implements IRenderer {
    private readonly fonts;
    private readonly barcodes;
    private readonly images;
    readonly outputMode: OutputMode;
    private readonly logger;
    constructor(fonts: FontRegistry, barcodes: BarcodeFactory, images: ImageCache);
    render(tree: LayoutTree, options?: RenderOptions): Promise<RenderResult>;
    renderLabelSheet(sheet: LabelSheetDocument, options?: RenderOptions): Promise<RenderResult>;
    private drawLabel;
    private drawDotBarcode;
    private registerFonts;
    private contentHeightMm;
    private prepareAssets;
    private drawPage;
    private drawRect;
    private withDash;
    private drawPath;
    private drawLine;
    private drawText;
    private drawTextBody;
    private plainPieces;
    private richPieces;
    private ascentPt;
    private drawPieces;
    private runWidthPt;
    private drawImage;
    private drawBarcode;
    private drawQrCode;
    private reportOverflow;
}
