import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CustomizationElement,
  DEFAULT_GENERIC_PERSONALIZATION_AREA,
  DEFAULT_LOGO_TRANSFORM,
  DEFAULT_TEXT_FONT,
  FOLHINHA_ART_ELEMENT_IDS,
  FULL_CANVAS_PERSONALIZATION_BOUNDS,
  FolhinhaArtBuilderInput,
  FolhinhaArtFieldStyleOverride,
  ImageCropRect,
  LogoTextItem,
  LogoTransform,
  MAX_CUSTOMIZATION_IMAGES,
  MAX_CUSTOMIZATION_TEXTS,
  ProductRotation,
  RenderableImageSource,
  TEXT_COLOR_SWATCHES,
  TEXT_FONT_OPTIONS,
  TEXT_LEADING_ICON_OPTIONS,
  TextLeadingIcon,
  WhiteBgRemovalMode,
  buildCustomizationElementsFromLegacy,
  buildFolhinhaArtElements,
  clampCanvasPan,
  computeCursorAnchoredZoom,
  createCanvasTextMeasurer,
  createProcessedLogoCanvas,
  ensureCanvasFontLoaded,
  exportMultiElementComposedBlob,
  findMaxFittingFolhinhaFontSize,
  getCustomizationElementBox,
  hitTestTopmostElement,
  isAcceptedLogoFile,
  normalizeImageCropRect,
  normalizeProductRotation,
  normalizeTextLeadingIcon,
  prepareCleanedBasePhoto,
  renderMultiElementComposition,
  resolveBasePhotoDimensions,
  resolveFolhinhaPersonalizationStrip,
  resolveWhiteBgMode,
  rotateCustomizationElementsByStep90,
  rotateProductOrientationStep,
  rotatedDimensions,
} from '../../core/logo-canvas.util';
import { PublicCatalogService } from '../../core/public-catalog.service';

export interface PublicLogoEditorResult {
  logoBlob: Blob | null;
  logoFileName: string;
  composedBlob: Blob;
  transform: LogoTransform;
  removeWhiteBg: boolean;
  whiteBgMode: WhiteBgRemovalMode;
  customTexts: LogoTextItem[];
  productRotation: ProductRotation;
  productFlipH?: boolean;
  productFlipV?: boolean;
  customizationElements: CustomizationElement[];
  elementBlobs: Record<string, Blob>;
}

interface PublicImageAsset {
  originalImage: HTMLImageElement;
  backgroundCutoutCanvas: HTMLCanvasElement | null;
  allWhiteCutoutCanvas: HTMLCanvasElement | null;
  blob: Blob;
  fileName: string;
}

interface FloatingElementToolbarState {
  type: 'TEXT' | 'IMAGE';
  left: number;
  top: number;
  color: string;
  fontFamily: string;
  whiteBgActive: boolean;
  leadingIcon: TextLeadingIcon;
  showIconPicker: boolean;
}

const MAX_LOGO_BYTES = 10 * 1024 * 1024;
const HANDLE_RADIUS = 8;
const ROTATE_HANDLE_OFFSET = 28;
const MIN_SCALE = 0.05;
const MAX_SCALE = 1.5;

@Component({
  selector: 'app-public-logo-editor',
  imports: [FormsModule],
  templateUrl: './public-logo-editor.html',
  styleUrl: './public-logo-editor.scss',
})
export class PublicLogoEditor implements OnChanges, OnDestroy {
  private readonly catalog = inject(PublicCatalogService);

  @Input() open = false;
  @Input() productName = '';
  @Input() productReference: string | null = null;
  @Input() variantId: number | null = null;
  @Input() baseImageUrl: string | null = null;
  @Input() initialLogoBlob: Blob | null = null;
  @Input() initialLogoFileName: string | null = null;
  @Input() initialTransform: LogoTransform | null = null;
  @Input() initialRemoveWhiteBg = false;
  @Input() initialWhiteBgMode: WhiteBgRemovalMode | null = null;
  @Input() initialCustomTexts: LogoTextItem[] | null = null;
  @Input() initialProductRotation: ProductRotation | null = null;
  @Input() initialProductFlipH = false;
  @Input() initialProductFlipV = false;
  @Input() initialCustomizationElements: CustomizationElement[] | null = null;
  @Input() initialElementBlobs: Record<string, Blob> | null = null;

  @Output() cancelled = new EventEmitter<void>();
  @Output() removed = new EventEmitter<void>();
  @Output() confirmed = new EventEmitter<PublicLogoEditorResult>();

  @ViewChild('stageCanvas') stageCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('cropCanvas') cropCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('fileInput') fileInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('artBuilderFileInput') artBuilderFileInputRef?: ElementRef<HTMLInputElement>;

  protected readonly loadingBase = signal(false);
  protected readonly exporting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly addMenuOpen = signal(false);
  protected readonly artBuilderOpen = signal(false);
  protected readonly artLogoMode = signal<'text' | 'image'>('text');
  protected readonly artLogoText = signal('');
  protected readonly artLogoFileName = signal<string | null>(null);
  protected readonly artPhone = signal('');
  protected readonly artWebsite = signal('');
  protected readonly artDescription = signal('');
  protected readonly artAddress = signal('');
  protected readonly artDraftSelectedId = signal<string | null>(null);
  protected readonly artDraftStyles = signal<Record<string, FolhinhaArtFieldStyleOverride>>({});
  protected readonly productRotation = signal<ProductRotation>(0);
  protected readonly productFlipH = signal(false);
  protected readonly productFlipV = signal(false);
  protected readonly hasProductOrientationChange = computed(
    () => this.productRotation() !== 0 || this.productFlipH() || this.productFlipV()
  );
  protected readonly zoomLevel = signal(1);
  protected readonly zoomPanX = signal(0);
  protected readonly zoomPanY = signal(0);
  protected readonly zoomPercent = computed(() => Math.round(this.zoomLevel() * 100));
  protected readonly cropModalOpen = signal(false);
  protected readonly cropRect = signal<ImageCropRect>({ x: 0, y: 0, w: 1, h: 1 });
  protected readonly cropTargetId = signal<string | null>(null);
  protected readonly cropTargetInArtBuilder = signal(false);
  protected readonly artLogoWhiteBgMode = computed<WhiteBgRemovalMode>(
    () => this.artDraftStyles()[FOLHINHA_ART_ELEMENT_IDS.logoImage]?.whiteBgMode ?? 'NONE'
  );
  protected readonly artPhoneIcon = computed<TextLeadingIcon>(
    () => normalizeTextLeadingIcon(this.artDraftStyles()[FOLHINHA_ART_ELEMENT_IDS.phone]?.leadingIcon)
  );
  protected readonly artLogoSizePercent = computed(() => {
    const logoEl = this.artDraftElements().find(el => el.id === FOLHINHA_ART_ELEMENT_IDS.logoImage);
    return Math.round((logoEl?.scale ?? DEFAULT_LOGO_TRANSFORM.scale) * 100);
  });
  protected readonly elements = signal<CustomizationElement[]>([]);
  protected readonly selectedElementId = signal<string | null>(null);
  protected readonly floatingElementToolbar = signal<FloatingElementToolbarState | null>(null);
  protected readonly colorSwatches = TEXT_COLOR_SWATCHES;
  protected readonly fontOptions = TEXT_FONT_OPTIONS;
  protected readonly leadingIconOptions = TEXT_LEADING_ICON_OPTIONS;
  protected readonly defaultTextFont = DEFAULT_TEXT_FONT;
  protected readonly maxImages = MAX_CUSTOMIZATION_IMAGES;
  protected readonly maxTexts = MAX_CUSTOMIZATION_TEXTS;

  protected readonly imageCount = computed(
    () => this.elements().filter(el => el.type === 'IMAGE').length
  );

  protected readonly textCount = computed(
    () => this.elements().filter(el => el.type === 'TEXT').length
  );

  protected readonly hasAnyElement = computed(() =>
    this.elements().some(el =>
      el.type === 'IMAGE'
        ? this.imageAssets.has(el.id)
        : (el.text || '').trim().length > 0
    )
  );

  protected readonly selectedElement = computed<CustomizationElement | null>(() => {
    const id = this.selectedElementId();
    if (!id) return null;
    return this.elements().find(el => el.id === id) ?? null;
  });

  protected readonly isImageSelected = computed(() => this.selectedElement()?.type === 'IMAGE');
  protected readonly isTextSelected = computed(() => this.selectedElement()?.type === 'TEXT');
  protected readonly hasSelection = computed(() => this.selectedElement() !== null);

  protected readonly selectedImageWhiteBgMode = computed<WhiteBgRemovalMode>(() => {
    const sel = this.selectedElement();
    if (!sel || sel.type !== 'IMAGE') return 'NONE';
    return resolveWhiteBgMode(sel.whiteBgMode, sel.removeWhiteBg);
  });

  protected readonly selectedSizeMin = computed(() => (this.isImageSelected() ? 5 : 1.5));
  protected readonly selectedSizeMax = computed(() => (this.isImageSelected() ? 150 : 20));
  protected readonly selectedSizeStep = computed(() => (this.isImageSelected() ? 1 : 0.5));
  protected readonly selectedSizeValue = computed(() => {
    const sel = this.selectedElement();
    if (!sel) return 0;
    if (sel.type === 'IMAGE') {
      return Math.round((sel.scale ?? DEFAULT_LOGO_TRANSFORM.scale) * 100);
    }
    return Math.round((sel.fontSize ?? 0.055) * 1000) / 10;
  });
  protected readonly selectedRotationValue = computed(() =>
    Math.round(this.selectedElement()?.rotation ?? 0)
  );

  private readonly productContext = signal<{ reference: string | null; imageUrl: string | null }>({
    reference: null,
    imageUrl: null,
  });

  protected readonly configuredStripArea = computed(() => {
    const ctx = this.productContext();
    return resolveFolhinhaPersonalizationStrip(ctx.reference, ctx.reference, ctx.imageUrl);
  });

  protected readonly personalizationStripArea = computed(
    () => this.configuredStripArea() ?? DEFAULT_GENERIC_PERSONALIZATION_AREA
  );

  protected readonly canApplyArtBuilder = computed(() => {
    const hasLogo =
      this.artLogoMode() === 'image'
        ? this.artLogoFileName() !== null && this.artLogoBlob !== null && this.artLogoImage !== null
        : this.artLogoText().trim().length > 0;
    return (
      hasLogo ||
      this.artPhone().trim().length > 0 ||
      this.artWebsite().trim().length > 0 ||
      this.artDescription().trim().length > 0 ||
      this.artAddress().trim().length > 0
    );
  });

  protected readonly artDraftElements = computed<CustomizationElement[]>(() => {
    if (!this.artBuilderOpen()) {
      return [];
    }
    return buildFolhinhaArtElements(
      this.getArtBuilderInput(),
      this.personalizationStripArea(),
      this.artDraftStyles(),
      this.canvasTextMeasurer,
    );
  });

  protected readonly selectedArtDraftElement = computed<CustomizationElement | null>(() => {
    const id = this.artDraftSelectedId();
    if (!id) return null;
    return this.artDraftElements().find(el => el.id === id) ?? null;
  });

  protected readonly selectedArtDraftSizePercent = computed(() => {
    const sel = this.selectedArtDraftElement();
    if (!sel) return 0;
    if (sel.type === 'IMAGE') {
      return Math.round((sel.scale ?? DEFAULT_LOGO_TRANSFORM.scale) * 100);
    }
    return Math.round((sel.fontSize ?? 0.022) * 1000) / 10;
  });

  protected readonly selectedArtDraftLabel = computed(() => {
    const id = this.artDraftSelectedId();
    switch (id) {
      case FOLHINHA_ART_ELEMENT_IDS.logoImage:
        return 'Logo (imagem)';
      case FOLHINHA_ART_ELEMENT_IDS.logoText:
        return 'Logo (nome)';
      case FOLHINHA_ART_ELEMENT_IDS.description:
        return 'Descrição';
      case FOLHINHA_ART_ELEMENT_IDS.phone:
        return 'Telefone';
      case FOLHINHA_ART_ELEMENT_IDS.website:
        return 'Site';
      case FOLHINHA_ART_ELEMENT_IDS.address:
        return 'Endereço';
      default:
        return 'Elemento selecionado';
    }
  });

  protected readonly canConfirm = computed(() =>
    this.hasAnyElement() && !this.loadingBase() && !this.exporting() && !this.artBuilderOpen()
  );

  private readonly canvasTextMeasurer = createCanvasTextMeasurer(600);
  private baseImage: HTMLImageElement | HTMLCanvasElement | null = null;
  private artLogoBlob: Blob | null = null;
  private artLogoImage: HTMLImageElement | null = null;
  private artLogoCutoutCanvas: HTMLCanvasElement | null = null;
  private readonly imageAssets = new Map<string, PublicImageAsset>();
  private dragMode: 'move' | 'scale' | 'rotate' | 'pan' | null = null;
  private activePointerId: number | null = null;
  private artDraftDragMoved = false;
  private panStartCursorX = 0;
  private panStartCursorY = 0;
  private panStartOffsetX = 0;
  private panStartOffsetY = 0;
  private panMoved = false;
  private cropSourceImage: HTMLImageElement | HTMLCanvasElement | null = null;
  private cropDragMode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | null = null;
  private cropPointerId: number | null = null;
  private cropDragStartX = 0;
  private cropDragStartY = 0;
  private cropStartRect: ImageCropRect = { x: 0, y: 0, w: 1, h: 1 };
  private dragStartX = 0;
  private dragStartY = 0;
  private dragStartPosX = 0.5;
  private dragStartPosY = 0.5;
  private dragStartScale = 0.35;
  private dragStartFontSize = 0.055;
  private dragStartRotation = 0;
  private dragStartDistance = 1;
  private dragStartAngle = 0;
  private tempObjectUrls: string[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] || changes['productReference'] || changes['baseImageUrl']) {
      this.productContext.set({
        reference: this.productReference,
        imageUrl: this.baseImageUrl,
      });
    }
    if (changes['open'] && this.open) {
      void this.initializeEditor();
    } else if (changes['open'] && !this.open) {
      this.cleanupObjectUrls();
    }
  }

  ngOnDestroy(): void {
    this.cleanupObjectUrls();
  }

  protected getElementLabel(el: CustomizationElement, index: number): string {
    if (el.type === 'IMAGE') {
      if (el.fileName?.trim()) {
        return el.fileName.trim();
      }
      const list = this.elements();
      const imgIndex = list.slice(0, index + 1).filter(item => item.type === 'IMAGE').length;
      return `Imagem ${imgIndex}`;
    }
    const text = (el.text || '').trim();
    return text.length > 0 ? text : 'Texto vazio';
  }

  protected toggleAddMenu(): void {
    if (this.loadingBase() || this.exporting()) {
      return;
    }
    this.artBuilderOpen.set(false);
    this.addMenuOpen.update(v => !v);
  }

  protected openArtBuilder(): void {
    if (this.loadingBase() || this.exporting()) {
      return;
    }
    this.addMenuOpen.set(false);
    this.errorMessage.set(null);
    this.artBuilderOpen.set(true);
    this.redraw();
  }

  protected closeArtBuilder(): void {
    this.dragMode = null;
    this.activePointerId = null;
    this.artDraftDragMoved = false;
    this.artBuilderOpen.set(false);
    this.artDraftSelectedId.set(null);
    this.floatingElementToolbar.set(null);
    this.errorMessage.set(null);
    this.redraw();
  }

  protected setArtLogoMode(mode: 'text' | 'image'): void {
    this.artLogoMode.set(mode);
    this.errorMessage.set(null);
    this.syncArtDraftSelection();
    this.redraw();
    if (mode === 'image') {
      this.triggerArtLogoPicker();
    }
  }

  protected onArtLogoTextChange(value: string): void {
    this.artLogoText.set(value ?? '');
    this.syncArtDraftSelection();
    this.redraw();
  }

  protected onArtDescriptionChange(value: string): void {
    this.artDescription.set(value ?? '');
    this.syncArtDraftSelection();
    this.redraw();
  }

  protected onArtPhoneChange(value: string): void {
    this.artPhone.set(value ?? '');
    this.syncArtDraftSelection();
    this.redraw();
  }

  protected onArtWebsiteChange(value: string): void {
    this.artWebsite.set(value ?? '');
    this.syncArtDraftSelection();
    this.redraw();
  }

  protected onArtAddressChange(value: string): void {
    this.artAddress.set(value ?? '');
    this.syncArtDraftSelection();
    this.redraw();
  }

  protected updateArtDraftTextColor(color: string): void {
    const sel = this.selectedArtDraftElement();
    if (!sel || sel.type !== 'TEXT') return;
    this.patchArtDraftStyle(sel.id, { color: color || '#111827' });
  }

  protected updateArtDraftTextFont(fontFamily: string): void {
    const sel = this.selectedArtDraftElement();
    if (!sel || sel.type !== 'TEXT') return;
    const nextFont = fontFamily || DEFAULT_TEXT_FONT;
    this.patchArtDraftStyle(sel.id, { fontFamily: nextFont });
    void ensureCanvasFontLoaded(nextFont).then(() => this.redraw());
  }

  protected setArtPhoneIcon(icon: TextLeadingIcon): void {
    this.patchArtDraftStyle(FOLHINHA_ART_ELEMENT_IDS.phone, { leadingIcon: icon });
  }

  protected onActiveTextIconChange(icon: TextLeadingIcon): void {
    if (this.artBuilderOpen()) {
      this.setArtPhoneIcon(icon);
      return;
    }
    this.updateSelectedTextIcon(icon);
  }

  protected onActiveTextColorChange(color: string): void {
    if (this.artBuilderOpen()) {
      this.updateArtDraftTextColor(color);
      return;
    }
    this.updateSelectedTextColor(color);
  }

  protected onActiveTextFontChange(fontFamily: string): void {
    if (this.artBuilderOpen()) {
      this.updateArtDraftTextFont(fontFamily);
      return;
    }
    this.updateSelectedTextFont(fontFamily);
  }

  protected onActiveImageRemoveWhiteToggle(): void {
    if (this.artBuilderOpen()) {
      this.toggleArtLogoRemoveWhite();
      return;
    }
    this.toggleRemoveWhite();
  }

  protected updateArtLogoSize(value: number): void {
    const clamped = Math.max(5, Math.min(150, Number(value) || 25));
    this.patchArtDraftStyle(FOLHINHA_ART_ELEMENT_IDS.logoImage, { scale: clamped / 100 });
  }

  protected updateArtDraftSize(value: number): void {
    const sel = this.selectedArtDraftElement();
    if (!sel) return;
    if (sel.type === 'IMAGE') {
      const clamped = Math.max(5, Math.min(150, Number(value) || 25));
      this.patchArtDraftStyle(sel.id, { scale: clamped / 100 });
    } else {
      const requested = Math.max(1.5, Math.min(12, Number(value) || 2.2)) / 100;
      const bounded = this.resolveBoundedArtDraftFontSize(sel.id, requested, sel.fontSize ?? 0.022);
      this.patchArtDraftStyle(sel.id, { fontSize: bounded });
    }
  }

  private getArtBuilderInput(): FolhinhaArtBuilderInput {
    return {
      logoMode: this.artLogoMode(),
      logoText: this.artLogoText(),
      logoImage:
        this.artLogoMode() === 'image' && this.artLogoFileName() && this.artLogoImage && this.artLogoBlob
          ? {
              fileName: this.artLogoFileName() || 'logo.png',
              width: this.artLogoImage.naturalWidth || 100,
              height: this.artLogoImage.naturalHeight || 100,
            }
          : null,
      phone: this.artPhone(),
      website: this.artWebsite(),
      description: this.artDescription(),
      address: this.artAddress(),
    };
  }

  private resolveBoundedArtDraftFontSize(
    id: string,
    requestedFontSize: number,
    currentFontSize: number,
  ): number {
    const configured = this.configuredStripArea();
    const layoutArea = configured ?? DEFAULT_GENERIC_PERSONALIZATION_AREA;
    const boundsArea = configured ?? FULL_CANVAS_PERSONALIZATION_BOUNDS;
    return findMaxFittingFolhinhaFontSize(
      id,
      requestedFontSize,
      currentFontSize,
      this.getArtBuilderInput(),
      layoutArea,
      this.artDraftStyles(),
      this.canvasTextMeasurer,
      boundsArea,
    );
  }

  protected toggleArtLogoRemoveWhite(): void {
    if (!this.artLogoImage) return;
    const id = FOLHINHA_ART_ELEMENT_IDS.logoImage;
    const current = this.artDraftStyles()[id]?.whiteBgMode ?? 'NONE';
    const nextMode: WhiteBgRemovalMode = current === 'NONE' ? 'ALL_WHITE' : 'NONE';
    if (nextMode === 'ALL_WHITE' && !this.artLogoCutoutCanvas) {
      this.artLogoCutoutCanvas = createProcessedLogoCanvas(this.artLogoImage, 'ALL_WHITE');
    }
    this.patchArtDraftStyle(id, { whiteBgMode: nextMode });
  }

  protected openCropForArtLogo(): void {
    if (!this.artLogoImage) return;
    const id = FOLHINHA_ART_ELEMENT_IDS.logoImage;
    const logoEl = this.artDraftElements().find(el => el.id === id);
    const mode = logoEl
      ? resolveWhiteBgMode(logoEl.whiteBgMode, logoEl.removeWhiteBg)
      : this.artLogoWhiteBgMode();
    this.cropSourceImage =
      mode !== 'NONE' && this.artLogoCutoutCanvas ? this.artLogoCutoutCanvas : this.artLogoImage;
    this.cropTargetId.set(id);
    this.cropTargetInArtBuilder.set(true);
    this.cropRect.set(normalizeImageCropRect(logoEl ?? this.artDraftStyles()[id]) ?? { x: 0, y: 0, w: 1, h: 1 });
    this.cropModalOpen.set(true);
    setTimeout(() => this.redrawCropCanvas(), 0);
  }

  protected openCropForSelectedImage(): void {
    if (this.artBuilderOpen()) {
      const sel = this.selectedArtDraftElement();
      if (!sel || sel.type !== 'IMAGE' || !this.artLogoImage) return;
      const mode = resolveWhiteBgMode(sel.whiteBgMode, sel.removeWhiteBg);
      this.cropSourceImage =
        mode !== 'NONE' && this.artLogoCutoutCanvas ? this.artLogoCutoutCanvas : this.artLogoImage;
      this.cropTargetId.set(sel.id);
      this.cropTargetInArtBuilder.set(true);
      this.cropRect.set(normalizeImageCropRect(sel) ?? { x: 0, y: 0, w: 1, h: 1 });
      this.cropModalOpen.set(true);
      setTimeout(() => this.redrawCropCanvas(), 0);
      return;
    }

    const sel = this.selectedElement();
    if (!sel || sel.type !== 'IMAGE') return;
    const asset = this.imageAssets.get(sel.id);
    if (!asset) return;
    const mode = resolveWhiteBgMode(sel.whiteBgMode, sel.removeWhiteBg);
    this.cropSourceImage =
      mode === 'BACKGROUND' && asset.backgroundCutoutCanvas
        ? asset.backgroundCutoutCanvas
        : mode === 'ALL_WHITE' && asset.allWhiteCutoutCanvas
          ? asset.allWhiteCutoutCanvas
          : asset.originalImage;
    this.cropTargetId.set(sel.id);
    this.cropTargetInArtBuilder.set(false);
    this.cropRect.set(normalizeImageCropRect(sel) ?? { x: 0, y: 0, w: 1, h: 1 });
    this.cropModalOpen.set(true);
    setTimeout(() => this.redrawCropCanvas(), 0);
  }

  protected applyCrop(): void {
    const id = this.cropTargetId();
    if (!id) {
      this.cancelCrop();
      return;
    }
    const r = this.cropRect();
    const normalized = normalizeImageCropRect({ cropX: r.x, cropY: r.y, cropW: r.w, cropH: r.h });
    const patch = normalized
      ? { cropX: normalized.x, cropY: normalized.y, cropW: normalized.w, cropH: normalized.h }
      : { cropX: null, cropY: null, cropW: null, cropH: null };

    if (this.cropTargetInArtBuilder()) {
      this.patchArtDraftStyle(id, patch);
    } else {
      this.elements.update(list => list.map(el => (el.id === id ? { ...el, ...patch } : el)));
      this.redraw();
    }
    this.cancelCrop();
  }

  protected resetCropToFullImage(): void {
    this.cropRect.set({ x: 0, y: 0, w: 1, h: 1 });
    this.applyCrop();
  }

  protected cancelCrop(): void {
    this.cropDragMode = null;
    this.cropPointerId = null;
    this.cropSourceImage = null;
    this.cropModalOpen.set(false);
    this.cropTargetId.set(null);
  }

  protected onCropPointerDown(event: PointerEvent): void {
    const canvas = this.cropCanvasRef?.nativeElement;
    if (!canvas || !this.cropSourceImage) return;
    const pt = this.getCanvasViewportPoint(event, canvas);
    const r = this.cropRect();
    const rx = r.x * canvas.width;
    const ry = r.y * canvas.height;
    const rw = r.w * canvas.width;
    const rh = r.h * canvas.height;
    const hitR = 16;

    const corners: Array<{ mode: 'nw' | 'ne' | 'sw' | 'se'; x: number; y: number }> = [
      { mode: 'nw', x: rx, y: ry },
      { mode: 'ne', x: rx + rw, y: ry },
      { mode: 'sw', x: rx, y: ry + rh },
      { mode: 'se', x: rx + rw, y: ry + rh },
    ];
    let mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | null = null;
    for (const c of corners) {
      if (Math.hypot(pt.x - c.x, pt.y - c.y) <= hitR) {
        mode = c.mode;
        break;
      }
    }
    if (!mode && pt.x >= rx && pt.x <= rx + rw && pt.y >= ry && pt.y <= ry + rh) {
      mode = 'move';
    }
    if (!mode) return;

    this.cropDragMode = mode;
    this.cropPointerId = event.pointerId;
    this.cropDragStartX = pt.x;
    this.cropDragStartY = pt.y;
    this.cropStartRect = { ...r };
    canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  protected onCropPointerMove(event: PointerEvent): void {
    if (!this.cropDragMode || this.cropPointerId !== event.pointerId) return;
    const canvas = this.cropCanvasRef?.nativeElement;
    if (!canvas) return;
    const pt = this.getCanvasViewportPoint(event, canvas);
    const dx = (pt.x - this.cropDragStartX) / Math.max(1, canvas.width);
    const dy = (pt.y - this.cropDragStartY) / Math.max(1, canvas.height);
    const s = this.cropStartRect;
    const minSize = 0.05;

    let x = s.x;
    let y = s.y;
    let w = s.w;
    let h = s.h;

    if (this.cropDragMode === 'move') {
      x = Math.max(0, Math.min(1 - s.w, s.x + dx));
      y = Math.max(0, Math.min(1 - s.h, s.y + dy));
    } else {
      const right = s.x + s.w;
      const bottom = s.y + s.h;
      if (this.cropDragMode === 'nw' || this.cropDragMode === 'sw') {
        x = Math.max(0, Math.min(right - minSize, s.x + dx));
        w = right - x;
      }
      if (this.cropDragMode === 'ne' || this.cropDragMode === 'se') {
        w = Math.max(minSize, Math.min(1 - s.x, s.w + dx));
      }
      if (this.cropDragMode === 'nw' || this.cropDragMode === 'ne') {
        y = Math.max(0, Math.min(bottom - minSize, s.y + dy));
        h = bottom - y;
      }
      if (this.cropDragMode === 'sw' || this.cropDragMode === 'se') {
        h = Math.max(minSize, Math.min(1 - s.y, s.h + dy));
      }
    }

    this.cropRect.set({
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      w: Number(w.toFixed(4)),
      h: Number(h.toFixed(4)),
    });
    this.redrawCropCanvas();
  }

  protected onCropPointerUp(event: PointerEvent): void {
    if (this.cropPointerId !== event.pointerId) return;
    const canvas = this.cropCanvasRef?.nativeElement;
    if (canvas && canvas.hasPointerCapture?.(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    this.cropDragMode = null;
    this.cropPointerId = null;
  }

  private redrawCropCanvas(): void {
    const canvas = this.cropCanvasRef?.nativeElement;
    const src = this.cropSourceImage;
    if (!canvas || !src) return;
    const dims = resolveBasePhotoDimensions(src);
    const ratio = Math.min(420 / dims.width, 320 / dims.height);
    const width = Math.max(160, Math.round(dims.width * ratio));
    const height = Math.max(120, Math.round(dims.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Light checkerboard background so transparent/white margins are visible
    const tile = 12;
    for (let y = 0; y < height; y += tile) {
      for (let x = 0; x < width; x += tile) {
        ctx.fillStyle = ((x / tile + y / tile) % 2 === 0) ? '#f1f5f9' : '#e2e8f0';
        ctx.fillRect(x, y, tile, tile);
      }
    }

    ctx.drawImage(src, 0, 0, width, height);

    const r = this.cropRect();
    const rx = r.x * width;
    const ry = r.y * height;
    const rw = r.w * width;
    const rh = r.h * height;

    // Darken outside crop rectangle
    ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
    ctx.fillRect(0, 0, width, ry);
    ctx.fillRect(0, ry + rh, width, height - (ry + rh));
    ctx.fillRect(0, ry, rx, rh);
    ctx.fillRect(rx + rw, ry, width - (rx + rw), rh);

    // Selection frame + corner handles
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);

    const corners = [
      { x: rx, y: ry },
      { x: rx + rw, y: ry },
      { x: rx, y: ry + rh },
      { x: rx + rw, y: ry + rh },
    ];
    for (const c of corners) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private patchArtDraftStyle(id: string, patch: FolhinhaArtFieldStyleOverride): void {
    this.artDraftStyles.update(current => ({
      ...current,
      [id]: { ...(current[id] ?? {}), ...patch },
    }));
    this.redraw();
  }

  private syncArtDraftSelection(): void {
    const currentId = this.artDraftSelectedId();
    if (!currentId) return;
    const stillExists = this.artDraftElements().some(el => el.id === currentId);
    if (!stillExists) {
      this.artDraftSelectedId.set(null);
    }
  }

  protected triggerArtLogoPicker(): void {
    this.artBuilderFileInputRef?.nativeElement.click();
  }

  protected clearArtLogoImage(): void {
    this.artLogoBlob = null;
    this.artLogoImage = null;
    this.artLogoCutoutCanvas = null;
    this.artLogoFileName.set(null);
    this.artDraftStyles.update(current => {
      const next = { ...current };
      delete next[FOLHINHA_ART_ELEMENT_IDS.logoImage];
      return next;
    });
    this.syncArtDraftSelection();
    this.redraw();
  }

  protected async onArtLogoFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!isAcceptedLogoFile(file)) {
      this.errorMessage.set('Formato não suportado. Envie uma imagem PNG ou JPG/JPEG.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      this.errorMessage.set('A imagem excede o limite de 10 MB.');
      return;
    }

    this.errorMessage.set(null);
    try {
      const img = await this.loadBlobAsImage(file);
      this.artLogoBlob = file;
      this.artLogoImage = img;
      const existingMode = this.artDraftStyles()[FOLHINHA_ART_ELEMENT_IDS.logoImage]?.whiteBgMode ?? 'NONE';
      this.artLogoCutoutCanvas =
        existingMode !== 'NONE' ? createProcessedLogoCanvas(img, existingMode) : null;
      this.patchArtDraftStyle(FOLHINHA_ART_ELEMENT_IDS.logoImage, {
        cropX: null,
        cropY: null,
        cropW: null,
        cropH: null,
      });
      this.artLogoFileName.set(file.name || 'logo.png');
      this.redraw();
    } catch {
      this.errorMessage.set('Não foi possível abrir a imagem selecionada.');
    }
  }

  protected applyArtBuilder(): void {
    if (!this.canApplyArtBuilder()) {
      this.errorMessage.set('Preencha ao menos um campo para montar a arte.');
      return;
    }

    const generated = this.artDraftElements().map(el => ({ ...el }));
    if (generated.length === 0) {
      this.errorMessage.set('Preencha ao menos um campo para montar a arte.');
      return;
    }

    const logoEl = generated.find(el => el.type === 'IMAGE');
    if (logoEl && this.artLogoImage && this.artLogoBlob) {
      const mode = resolveWhiteBgMode(logoEl.whiteBgMode, logoEl.removeWhiteBg);
      this.imageAssets.set(logoEl.id, {
        originalImage: this.artLogoImage,
        backgroundCutoutCanvas:
          mode === 'BACKGROUND'
            ? createProcessedLogoCanvas(this.artLogoImage, 'BACKGROUND')
            : null,
        allWhiteCutoutCanvas:
          mode === 'ALL_WHITE'
            ? (this.artLogoCutoutCanvas ?? createProcessedLogoCanvas(this.artLogoImage, 'ALL_WHITE'))
            : null,
        blob: this.artLogoBlob,
        fileName: logoEl.fileName || 'logo.png',
      });
    }

    const keepSelection = this.artDraftSelectedId();
    const nextSelected =
      keepSelection && generated.some(el => el.id === keepSelection)
        ? keepSelection
        : generated[0].id;

    this.elements.set(generated);
    this.selectedElementId.set(nextSelected);
    this.artBuilderOpen.set(false);
    this.artDraftSelectedId.set(null);
    this.errorMessage.set(null);
    this.redraw();
  }

  protected chooseAddImage(): void {
    this.addMenuOpen.set(false);
    if (this.imageCount() >= this.maxImages) {
      this.errorMessage.set(`Limite máximo de ${this.maxImages} imagens por personalização.`);
      return;
    }
    this.errorMessage.set(null);
    this.fileInputRef?.nativeElement.click();
  }

  protected chooseAddText(): void {
    this.addMenuOpen.set(false);
    this.addCustomText();
  }

  protected selectElement(id: string): void {
    if (this.elements().some(el => el.id === id)) {
      this.selectedElementId.set(id);
      this.redraw();
    }
  }

  protected removeElement(id: string): void {
    const current = this.elements();
    const idx = current.findIndex(el => el.id === id);
    if (idx < 0) return;
    const next = current.filter(el => el.id !== id);
    this.imageAssets.delete(id);
    this.elements.set(next);
    if (this.selectedElementId() === id) {
      this.selectedElementId.set(
        next.length > 0 ? next[Math.min(idx, next.length - 1)].id : null
      );
    }
    this.errorMessage.set(null);
    this.redraw();
  }

  protected removeSelectedElement(): void {
    const id = this.selectedElementId();
    if (id) {
      this.removeElement(id);
    }
  }

  protected addCustomText(): void {
    if (this.textCount() >= this.maxTexts) {
      this.errorMessage.set(`Limite máximo de ${this.maxTexts} textos por personalização.`);
      return;
    }
    const offset = (this.textCount() % 5) * 0.06;
    const id = `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextText: CustomizationElement = {
      id,
      type: 'TEXT',
      text: 'Seu texto',
      posX: 0.5,
      posY: Math.min(0.88, 0.72 + offset),
      fontSize: 0.055,
      color: '#111827',
      rotation: 0,
    };
    this.elements.update(list => [...list, nextText]);
    this.selectedElementId.set(id);
    this.errorMessage.set(null);
    this.redraw();
  }

  protected updateSelectedTextContent(value: string): void {
    const id = this.selectedElementId();
    if (!id) return;
    const clamped = (value ?? '').slice(0, 120);
    this.elements.update(list =>
      list.map(el => (el.id === id && el.type === 'TEXT' ? { ...el, text: clamped } : el))
    );
    this.redraw();
  }

  protected updateSelectedTextColor(color: string): void {
    const id = this.selectedElementId();
    if (!id) return;
    this.elements.update(list =>
      list.map(el => (el.id === id && el.type === 'TEXT' ? { ...el, color: color || '#111827' } : el))
    );
    this.redraw();
  }

  protected updateSelectedTextFont(fontFamily: string): void {
    const id = this.selectedElementId();
    if (!id) return;
    const nextFont = fontFamily || DEFAULT_TEXT_FONT;
    this.elements.update(list =>
      list.map(el =>
        el.id === id && el.type === 'TEXT'
          ? { ...el, fontFamily: nextFont }
          : el
      )
    );
    this.redraw();
    void ensureCanvasFontLoaded(nextFont).then(() => this.redraw());
  }

  protected updateSelectedTextIcon(icon: TextLeadingIcon): void {
    const id = this.selectedElementId();
    if (!id) return;
    this.elements.update(list =>
      list.map(el =>
        el.id === id && el.type === 'TEXT'
          ? { ...el, leadingIcon: icon }
          : el
      )
    );
    this.redraw();
  }

  protected toggleRemoveWhite(): void {
    const sel = this.selectedElement();
    if (!sel || sel.type !== 'IMAGE') return;
    const asset = this.imageAssets.get(sel.id);
    if (!asset) return;

    const current = resolveWhiteBgMode(sel.whiteBgMode, sel.removeWhiteBg);
    const nextMode: WhiteBgRemovalMode = current === 'NONE' ? 'ALL_WHITE' : 'NONE';
    if (nextMode === 'ALL_WHITE' && !asset.allWhiteCutoutCanvas) {
      asset.allWhiteCutoutCanvas = createProcessedLogoCanvas(asset.originalImage, 'ALL_WHITE');
    }
    this.elements.update(list =>
      list.map(el =>
        el.id === sel.id
          ? { ...el, whiteBgMode: nextMode, removeWhiteBg: nextMode !== 'NONE' }
          : el
      )
    );
    this.redraw();
  }

  protected onSelectedSizeChange(value: number): void {
    const sel = this.selectedElement();
    if (!sel) return;
    if (sel.type === 'IMAGE') {
      const clamped = Math.max(5, Math.min(150, Number(value) || 35));
      this.elements.update(list =>
        list.map(el => (el.id === sel.id ? { ...el, scale: clamped / 100 } : el))
      );
    } else {
      const clamped = Math.max(1.5, Math.min(20, Number(value) || 5.5));
      this.elements.update(list =>
        list.map(el => (el.id === sel.id ? { ...el, fontSize: clamped / 100 } : el))
      );
    }
    this.redraw();
  }

  protected onSelectedRotationChange(value: number): void {
    const sel = this.selectedElement();
    if (!sel) return;
    const clamped = Math.max(-180, Math.min(180, Number(value) || 0));
    this.elements.update(list =>
      list.map(el => (el.id === sel.id ? { ...el, rotation: clamped } : el))
    );
    this.redraw();
  }

  protected resetSelectedRotation(): void {
    this.onSelectedRotationChange(0);
  }

  protected centerSelectedElement(): void {
    const sel = this.selectedElement();
    if (!sel) return;
    this.elements.update(list =>
      list.map(el => (el.id === sel.id ? { ...el, posX: 0.5, posY: 0.5 } : el))
    );
    this.redraw();
  }

  protected resetZoom(): void {
    this.zoomLevel.set(1);
    this.zoomPanX.set(0);
    this.zoomPanY.set(0);
    this.redraw();
  }

  protected onCanvasWheel(event: WheelEvent): void {
    if (!this.baseImage || event.deltaY === 0) {
      return;
    }
    if (this.zoomLevel() <= 1 && event.deltaY > 0) {
      return;
    }
    const canvas = this.stageCanvasRef?.nativeElement;
    if (!canvas) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const cursorX = (event.clientX - rect.left) * scaleX;
    const cursorY = (event.clientY - rect.top) * scaleY;

    const next = computeCursorAnchoredZoom(
      {
        zoom: this.zoomLevel(),
        panX: this.zoomPanX(),
        panY: this.zoomPanY(),
      },
      cursorX,
      cursorY,
      canvas.width,
      canvas.height,
      event.deltaY,
    );

    this.zoomLevel.set(next.zoom);
    this.zoomPanX.set(next.panX);
    this.zoomPanY.set(next.panY);
    this.redraw();
  }

  protected rotateProductLeft(): void {
    this.rotateProductBy(-1);
  }

  protected rotateProductRight(): void {
    this.rotateProductBy(1);
  }

  protected toggleProductFlipH(): void {
    if (!this.baseImage) return;
    this.productFlipH.update(v => !v);
    this.redraw();
  }

  protected toggleProductFlipV(): void {
    if (!this.baseImage) return;
    this.productFlipV.update(v => !v);
    this.redraw();
  }

  protected resetProductOrientation(): void {
    const current = this.productRotation();
    if (current !== 0) {
      const stepsClockwise = ((360 - current) / 90) % 4;
      for (let i = 0; i < stepsClockwise; i++) {
        this.rotateProductBy(1);
      }
    }
    this.productFlipH.set(false);
    this.productFlipV.set(false);
    this.redraw();
  }

  private rotateProductBy(direction: 1 | -1): void {
    if (!this.baseImage) return;
    const baseDims = resolveBasePhotoDimensions(this.baseImage);
    const oldDims = rotatedDimensions(
      baseDims.width,
      baseDims.height,
      this.productRotation(),
    );
    const rotated = rotateCustomizationElementsByStep90(
      direction,
      oldDims.width,
      oldDims.height,
      this.elements(),
    );
    this.elements.set(rotated);
    const next = rotateProductOrientationStep(
      {
        rotation: this.productRotation(),
        flipH: this.productFlipH(),
        flipV: this.productFlipV(),
      },
      direction,
    );
    this.productRotation.set(next.rotation);
    this.productFlipH.set(next.flipH);
    this.productFlipV.set(next.flipV);
    this.zoomLevel.set(1);
    this.zoomPanX.set(0);
    this.zoomPanY.set(0);
    this.redraw();
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (this.imageCount() >= this.maxImages) {
      this.errorMessage.set(`Limite máximo de ${this.maxImages} imagens por personalização.`);
      return;
    }
    if (!isAcceptedLogoFile(file)) {
      this.errorMessage.set('Formato não suportado. Envie uma imagem PNG ou JPG/JPEG.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      this.errorMessage.set('A imagem excede o limite de 10 MB.');
      return;
    }

    this.errorMessage.set(null);
    try {
      const img = await this.loadBlobAsImage(file);
      const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const offset = (this.imageCount() % 4) * 0.04;
      const nextElement: CustomizationElement = {
        id,
        type: 'IMAGE',
        imageUrl: null,
        fileName: file.name || `imagem-${this.imageCount() + 1}.png`,
        posX: Math.min(0.75, DEFAULT_LOGO_TRANSFORM.posX + offset),
        posY: Math.min(0.75, DEFAULT_LOGO_TRANSFORM.posY + offset),
        scale: DEFAULT_LOGO_TRANSFORM.scale,
        rotation: 0,
        removeWhiteBg: false,
        whiteBgMode: 'NONE',
      };
      this.imageAssets.set(id, {
        originalImage: img,
        backgroundCutoutCanvas: null,
        allWhiteCutoutCanvas: null,
        blob: file,
        fileName: file.name || 'logo.png',
      });
      this.elements.update(list => [...list, nextElement]);
      this.selectedElementId.set(id);
      this.redraw();
    } catch {
      this.errorMessage.set('Não foi possível abrir o arquivo selecionado.');
    }
  }

  protected onPointerDown(event: PointerEvent): void {
    const canvas = this.stageCanvasRef?.nativeElement;
    if (!canvas || !this.baseImage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = this.getCanvasPoint(event, canvas);
    const invZoom = 1 / Math.max(1, this.zoomLevel());
    const handleHitRadius = (HANDLE_RADIUS + 8) * invZoom;

    if (this.artBuilderOpen()) {
      const draftElements = this.artDraftElements();
      const draftSources = this.buildArtDraftImageSourcesMap(draftElements);
      const draftSel = this.selectedArtDraftElement();
      if (draftSel) {
        const selBox = getCustomizationElementBox(ctx, draftSel, canvas.width, canvas.height, draftSources);
        if (selBox) {
          const local = this.toLocalCoords(pt.x, pt.y, selBox.cx, selBox.cy, selBox.rotationRad);
          const halfW = selBox.width / 2;
          const halfH = selBox.height / 2;
          const corners = [
            { x: -halfW, y: -halfH },
            { x: halfW, y: -halfH },
            { x: halfW, y: halfH },
            { x: -halfW, y: halfH },
          ];
          if (corners.some(c => Math.hypot(local.x - c.x, local.y - c.y) <= handleHitRadius)) {
            this.beginDrag(event, canvas, 'scale', pt, draftSel, selBox);
            return;
          }
        }
      }

      const hit = hitTestTopmostElement(ctx, pt.x, pt.y, canvas.width, canvas.height, draftElements, draftSources);
      if (hit) {
        this.artDraftSelectedId.set(hit.id);
        const box = getCustomizationElementBox(ctx, hit, canvas.width, canvas.height, draftSources);
        if (box) {
          this.beginDrag(event, canvas, 'move', pt, hit, box);
        }
        this.redraw();
        return;
      }
      if (this.zoomLevel() > 1) {
        this.beginPan(event, canvas);
        return;
      }
      if (this.artDraftSelectedId() !== null) {
        this.artDraftSelectedId.set(null);
        this.redraw();
      }
      return;
    }

    const imageSources = this.buildImageSourcesMap();
    const selected = this.selectedElement();

    if (selected) {
      const selBox = getCustomizationElementBox(ctx, selected, canvas.width, canvas.height, imageSources);
      if (selBox) {
        const local = this.toLocalCoords(pt.x, pt.y, selBox.cx, selBox.cy, selBox.rotationRad);
        const halfW = selBox.width / 2;
        const halfH = selBox.height / 2;
        const rotHandleY = -(halfH + ROTATE_HANDLE_OFFSET * invZoom);
        if (Math.hypot(local.x, local.y - rotHandleY) <= handleHitRadius) {
          this.beginDrag(event, canvas, 'rotate', pt, selected, selBox);
          return;
        }
        const corners = [
          { x: -halfW, y: -halfH },
          { x: halfW, y: -halfH },
          { x: halfW, y: halfH },
          { x: -halfW, y: halfH },
        ];
        if (corners.some(c => Math.hypot(local.x - c.x, local.y - c.y) <= handleHitRadius)) {
          this.beginDrag(event, canvas, 'scale', pt, selected, selBox);
          return;
        }
      }
    }

    const hit = hitTestTopmostElement(ctx, pt.x, pt.y, canvas.width, canvas.height, this.elements(), imageSources);
    if (hit) {
      this.selectedElementId.set(hit.id);
      const box = getCustomizationElementBox(ctx, hit, canvas.width, canvas.height, imageSources);
      if (box) {
        this.beginDrag(event, canvas, 'move', pt, hit, box);
      }
      this.redraw();
      return;
    }

    if (this.zoomLevel() > 1) {
      this.beginPan(event, canvas);
      return;
    }

    if (this.selectedElementId() !== null) {
      this.selectedElementId.set(null);
      this.redraw();
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.dragMode || this.activePointerId !== event.pointerId) return;
    const canvas = this.stageCanvasRef?.nativeElement;
    if (!canvas) return;

    if (this.dragMode === 'pan') {
      const vp = this.getCanvasViewportPoint(event, canvas);
      const dx = vp.x - this.panStartCursorX;
      const dy = vp.y - this.panStartCursorY;
      if (!this.panMoved && Math.hypot(dx, dy) >= 2) {
        this.panMoved = true;
      }
      const clamped = clampCanvasPan(
        this.panStartOffsetX + dx,
        this.panStartOffsetY + dy,
        canvas.width,
        canvas.height,
        this.zoomLevel(),
      );
      this.zoomPanX.set(clamped.panX);
      this.zoomPanY.set(clamped.panY);
      this.redraw();
      return;
    }

    if (this.artBuilderOpen()) {
      const draftSel = this.selectedArtDraftElement();
      if (!draftSel) return;
      const pt = this.getCanvasPoint(event, canvas);
      if (this.dragMode === 'move') {
        const threshold = 2 / Math.max(1, this.zoomLevel());
        if (!this.artDraftDragMoved && Math.hypot(pt.x - this.dragStartX, pt.y - this.dragStartY) < threshold) {
          return;
        }
        this.artDraftDragMoved = true;
        const dx = (pt.x - this.dragStartX) / canvas.width;
        const dy = (pt.y - this.dragStartY) / canvas.height;
        const nextPosX = Number(Math.max(0.02, Math.min(0.98, this.dragStartPosX + dx)).toFixed(4));
        const nextPosY = Number(Math.max(0.02, Math.min(0.98, this.dragStartPosY + dy)).toFixed(4));
        this.patchArtDraftStyle(draftSel.id, { posX: nextPosX, posY: nextPosY });
        return;
      }
      if (this.dragMode === 'scale') {
        const centerX = canvas.width * draftSel.posX;
        const centerY = canvas.height * draftSel.posY;
        const dist = Math.max(8, Math.hypot(pt.x - centerX, pt.y - centerY));
        const ratio = dist / Math.max(8, this.dragStartDistance);
        if (draftSel.type === 'IMAGE') {
          const nextScale = Number(Math.max(MIN_SCALE, Math.min(MAX_SCALE, this.dragStartScale * ratio)).toFixed(4));
          this.patchArtDraftStyle(draftSel.id, { scale: nextScale });
        } else {
          const requestedFontSize = Math.max(0.015, Math.min(0.12, this.dragStartFontSize * ratio));
          const boundedFontSize = this.resolveBoundedArtDraftFontSize(
            draftSel.id,
            requestedFontSize,
            draftSel.fontSize ?? this.dragStartFontSize,
          );
          this.patchArtDraftStyle(draftSel.id, { fontSize: boundedFontSize });
        }
        return;
      }
      return;
    }

    const sel = this.selectedElement();
    if (!sel) return;

    const pt = this.getCanvasPoint(event, canvas);
    if (this.dragMode === 'move') {
      const dx = (pt.x - this.dragStartX) / canvas.width;
      const dy = (pt.y - this.dragStartY) / canvas.height;
      const nextPosX = Math.max(0.02, Math.min(0.98, this.dragStartPosX + dx));
      const nextPosY = Math.max(0.02, Math.min(0.98, this.dragStartPosY + dy));
      this.elements.update(list =>
        list.map(el => (el.id === sel.id ? { ...el, posX: nextPosX, posY: nextPosY } : el))
      );
      this.redraw();
      return;
    }

    const centerX = canvas.width * sel.posX;
    const centerY = canvas.height * sel.posY;

    if (this.dragMode === 'scale') {
      const dist = Math.max(8, Math.hypot(pt.x - centerX, pt.y - centerY));
      const ratio = dist / Math.max(8, this.dragStartDistance);
      if (sel.type === 'IMAGE') {
        const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, this.dragStartScale * ratio));
        this.elements.update(list =>
          list.map(el => (el.id === sel.id ? { ...el, scale: nextScale } : el))
        );
      } else {
        const nextFontSize = Math.max(0.015, Math.min(0.20, this.dragStartFontSize * ratio));
        this.elements.update(list =>
          list.map(el => (el.id === sel.id ? { ...el, fontSize: nextFontSize } : el))
        );
      }
      this.redraw();
      return;
    }

    if (this.dragMode === 'rotate') {
      const angle = Math.atan2(pt.y - centerY, pt.x - centerX);
      const deltaDeg = ((angle - this.dragStartAngle) * 180) / Math.PI;
      let nextDeg = this.dragStartRotation + deltaDeg;
      while (nextDeg > 180) nextDeg -= 360;
      while (nextDeg < -180) nextDeg += 360;
      const rounded = Math.round(nextDeg);
      this.elements.update(list =>
        list.map(el => (el.id === sel.id ? { ...el, rotation: rounded } : el))
      );
      this.redraw();
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    if (this.activePointerId !== event.pointerId) return;
    const canvas = this.stageCanvasRef?.nativeElement;
    if (canvas && canvas.hasPointerCapture?.(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    const wasTapOnEmptyWhileZoomed = this.dragMode === 'pan' && !this.panMoved;
    this.dragMode = null;
    this.activePointerId = null;
    this.artDraftDragMoved = false;
    this.panMoved = false;
    if (wasTapOnEmptyWhileZoomed) {
      if (this.artBuilderOpen()) {
        if (this.artDraftSelectedId() !== null) {
          this.artDraftSelectedId.set(null);
          this.redraw();
        }
      } else if (this.selectedElementId() !== null) {
        this.selectedElementId.set(null);
        this.redraw();
      }
    }
  }

  protected async confirm(): Promise<void> {
    if (!this.baseImage || this.exporting()) return;

    const validElements: CustomizationElement[] = [];
    const elementBlobs: Record<string, Blob> = {};

    for (const el of this.elements()) {
      if (el.type === 'IMAGE') {
        const asset = this.imageAssets.get(el.id);
        if (!asset) continue;
        const mode = resolveWhiteBgMode(el.whiteBgMode, el.removeWhiteBg);
        elementBlobs[el.id] = asset.blob;
        validElements.push({
          id: el.id,
          type: 'IMAGE',
          imageUrl: null,
          fileName: el.fileName || asset.fileName,
          posX: Number(el.posX.toFixed(4)),
          posY: Number(el.posY.toFixed(4)),
          scale: Number((el.scale ?? DEFAULT_LOGO_TRANSFORM.scale).toFixed(4)),
          rotation: Number((el.rotation ?? 0).toFixed(2)),
          removeWhiteBg: mode !== 'NONE',
          whiteBgMode: mode,
          cropX: normalizeImageCropRect(el)?.x ?? null,
          cropY: normalizeImageCropRect(el)?.y ?? null,
          cropW: normalizeImageCropRect(el)?.w ?? null,
          cropH: normalizeImageCropRect(el)?.h ?? null,
        });
      } else {
        const text = (el.text || '').trim();
        if (!text) continue;
        validElements.push({
          id: el.id,
          type: 'TEXT',
          text: text.slice(0, 120),
          posX: Number(el.posX.toFixed(4)),
          posY: Number(el.posY.toFixed(4)),
          fontSize: Number((el.fontSize ?? 0.055).toFixed(4)),
          color: el.color || '#111827',
          fontFamily: el.fontFamily || DEFAULT_TEXT_FONT,
          leadingIcon: normalizeTextLeadingIcon(el.leadingIcon),
          rotation: Number((el.rotation ?? 0).toFixed(2)),
        });
      }
    }

    if (validElements.length === 0) {
      this.removed.emit();
      return;
    }

    this.exporting.set(true);
    this.errorMessage.set(null);
    try {
      const fontsToLoad = new Set(
        validElements
          .filter(el => el.type === 'TEXT')
          .map(el => el.fontFamily || DEFAULT_TEXT_FONT)
      );
      await Promise.all(Array.from(fontsToLoad).map(f => ensureCanvasFontLoaded(f, 36)));

      const imageSources = this.buildImageSourcesMap();
      const composedBlob = await exportMultiElementComposedBlob(
        this.baseImage,
        validElements,
        imageSources,
        this.productRotation(),
        this.productFlipH(),
        this.productFlipV(),
      );

      const firstImg = validElements.find(el => el.type === 'IMAGE') ?? null;
      const firstBlob = firstImg ? (elementBlobs[firstImg.id] ?? null) : null;
      const firstMode = firstImg
        ? resolveWhiteBgMode(firstImg.whiteBgMode, firstImg.removeWhiteBg)
        : 'NONE';

      const derivedTexts: LogoTextItem[] = validElements
        .filter(el => el.type === 'TEXT')
        .map(el => ({
          id: el.id,
          text: el.text || '',
          posX: el.posX,
          posY: el.posY,
          fontSize: el.fontSize ?? 0.055,
          color: el.color || '#111827',
          rotation: el.rotation ?? 0,
          fontFamily: el.fontFamily || DEFAULT_TEXT_FONT,
          leadingIcon: normalizeTextLeadingIcon(el.leadingIcon),
        }));

      this.confirmed.emit({
        logoBlob: firstBlob,
        logoFileName: firstImg?.fileName || 'logo.png',
        composedBlob,
        transform: firstImg
          ? {
              posX: firstImg.posX,
              posY: firstImg.posY,
              scale: firstImg.scale ?? DEFAULT_LOGO_TRANSFORM.scale,
              rotation: firstImg.rotation ?? 0,
            }
          : { ...DEFAULT_LOGO_TRANSFORM },
        removeWhiteBg: firstMode !== 'NONE',
        whiteBgMode: firstMode,
        customTexts: derivedTexts,
        productRotation: this.productRotation(),
        productFlipH: this.productFlipH(),
        productFlipV: this.productFlipV(),
        customizationElements: validElements,
        elementBlobs,
      });
    } catch {
      this.errorMessage.set('Não foi possível gerar a prévia personalizada. Tente novamente.');
    } finally {
      this.exporting.set(false);
    }
  }

  protected cancel(): void {
    this.addMenuOpen.set(false);
    this.cancelled.emit();
  }

  private async initializeEditor(): Promise<void> {
    this.cleanupObjectUrls();
    this.errorMessage.set(null);
    this.addMenuOpen.set(false);
    this.artBuilderOpen.set(false);
    this.artLogoMode.set('text');
    this.artLogoText.set('');
    this.artLogoFileName.set(null);
    this.artPhone.set('');
    this.artWebsite.set('');
    this.artDescription.set('');
    this.artAddress.set('');
    this.artDraftSelectedId.set(null);
    this.artDraftStyles.set({});
    this.floatingElementToolbar.set(null);
    this.artLogoBlob = null;
    this.artLogoImage = null;
    this.artLogoCutoutCanvas = null;
    this.loadingBase.set(true);
    this.baseImage = null;
    this.imageAssets.clear();
    this.selectedElementId.set(null);
    this.productRotation.set(normalizeProductRotation(this.initialProductRotation));
    this.productFlipH.set(Boolean(this.initialProductFlipH));
    this.productFlipV.set(Boolean(this.initialProductFlipV));
    this.zoomLevel.set(1);
    this.zoomPanX.set(0);
    this.zoomPanY.set(0);
    this.cancelCrop();

    const restoredElements = buildCustomizationElementsFromLegacy({
      customizationElements: this.initialCustomizationElements,
      hasLegacyLogo: this.initialLogoBlob !== null,
      logoFileName: this.initialLogoFileName,
      logoPosX: this.initialTransform?.posX ?? DEFAULT_LOGO_TRANSFORM.posX,
      logoPosY: this.initialTransform?.posY ?? DEFAULT_LOGO_TRANSFORM.posY,
      logoScale: this.initialTransform?.scale ?? DEFAULT_LOGO_TRANSFORM.scale,
      logoRotation: this.initialTransform?.rotation ?? DEFAULT_LOGO_TRANSFORM.rotation,
      logoRemoveWhiteBg: this.initialRemoveWhiteBg,
      logoWhiteBgMode: this.initialWhiteBgMode,
      customTexts: this.initialCustomTexts,
    });

    try {
      const rawBaseImage = await this.loadBaseImage();
      this.baseImage = prepareCleanedBasePhoto(rawBaseImage, this.productReference, this.baseImageUrl);
    } catch {
      this.errorMessage.set('Não foi possível carregar a foto deste produto para personalização.');
      this.loadingBase.set(false);
      return;
    }

    const hydratedElements: CustomizationElement[] = [];
    const blobsMap = this.initialElementBlobs ?? {};
    let loadedImageCount = 0;

    for (const el of restoredElements) {
      if (el.type === 'IMAGE') {
        const blob = blobsMap[el.id] ?? (loadedImageCount === 0 ? this.initialLogoBlob : null);
        if (!blob) {
          continue;
        }
        try {
          const img = await this.loadBlobAsImage(blob);
          const mode = resolveWhiteBgMode(el.whiteBgMode, el.removeWhiteBg);
          this.imageAssets.set(el.id, {
            originalImage: img,
            backgroundCutoutCanvas: mode === 'BACKGROUND' ? createProcessedLogoCanvas(img, 'BACKGROUND') : null,
            allWhiteCutoutCanvas: mode === 'ALL_WHITE' ? createProcessedLogoCanvas(img, 'ALL_WHITE') : null,
            blob,
            fileName: el.fileName || this.initialLogoFileName || 'logo.png',
          });
          hydratedElements.push(el);
          loadedImageCount++;
        } catch {
          // Skip broken image blob while keeping other elements intact
        }
      } else {
        hydratedElements.push(el);
      }
    }

    this.elements.set(hydratedElements);
    if (hydratedElements.length > 0) {
      this.selectedElementId.set(hydratedElements[hydratedElements.length - 1].id);
    }

    const restoredFonts = new Set(
      hydratedElements
        .filter(el => el.type === 'TEXT' && el.fontFamily)
        .map(el => el.fontFamily as string)
    );
    if (restoredFonts.size > 0) {
      await Promise.all(Array.from(restoredFonts).map(f => ensureCanvasFontLoaded(f, 24)));
    }

    this.loadingBase.set(false);
    setTimeout(() => this.redraw(), 0);
  }

  private async loadBaseImage(): Promise<HTMLImageElement> {
    if (this.variantId) {
      const domain = encodeURIComponent(this.catalog.currentDomain());
      const proxyUrl = `/api/public/catalog/variant-photo/${this.variantId}?domain=${domain}`;
      try {
        return await this.loadUrlAsImage(proxyUrl, true);
      } catch {
        // fallback below
      }
    }
    if (this.baseImageUrl) {
      return await this.loadUrlAsImage(this.baseImageUrl, true);
    }
    throw new Error('Base image unavailable');
  }

  private loadUrlAsImage(url: string, withCors: boolean): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (withCors) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = url;
    });
  }

  private loadBlobAsImage(blob: Blob): Promise<HTMLImageElement> {
    const objUrl = URL.createObjectURL(blob);
    this.tempObjectUrls.push(objUrl);
    return this.loadUrlAsImage(objUrl, false);
  }

  private buildArtDraftImageSourcesMap(draftElements: CustomizationElement[]): Map<string, RenderableImageSource> {
    const map = new Map<string, RenderableImageSource>();
    const draftLogoEl = draftElements.find(el => el.type === 'IMAGE');
    if (draftLogoEl && this.artLogoImage) {
      const mode = resolveWhiteBgMode(draftLogoEl.whiteBgMode, draftLogoEl.removeWhiteBg);
      const source =
        mode !== 'NONE' && this.artLogoCutoutCanvas
          ? this.artLogoCutoutCanvas
          : this.artLogoImage;
      map.set(draftLogoEl.id, {
        source,
        width: this.artLogoImage.naturalWidth,
        height: this.artLogoImage.naturalHeight,
      });
    }
    return map;
  }

  private buildImageSourcesMap(): Map<string, RenderableImageSource> {
    const map = new Map<string, RenderableImageSource>();
    for (const el of this.elements()) {
      if (el.type !== 'IMAGE') continue;
      const asset = this.imageAssets.get(el.id);
      if (!asset) continue;
      const mode = resolveWhiteBgMode(el.whiteBgMode, el.removeWhiteBg);
      const source =
        mode === 'BACKGROUND' && asset.backgroundCutoutCanvas
          ? asset.backgroundCutoutCanvas
          : mode === 'ALL_WHITE' && asset.allWhiteCutoutCanvas
            ? asset.allWhiteCutoutCanvas
            : asset.originalImage;
      map.set(el.id, {
        source,
        width: asset.originalImage.naturalWidth,
        height: asset.originalImage.naturalHeight,
      });
    }
    return map;
  }

  private redraw(): void {
    const canvas = this.stageCanvasRef?.nativeElement;
    if (!canvas || !this.baseImage) return;

    const maxW = 540;
    const maxH = 440;
    const baseDims = resolveBasePhotoDimensions(this.baseImage);
    const dims = rotatedDimensions(
      baseDims.width,
      baseDims.height,
      this.productRotation(),
    );
    const ratio = Math.min(maxW / dims.width, maxH / dims.height);
    const width = Math.max(200, Math.round(dims.width * ratio));
    const height = Math.max(200, Math.round(dims.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const zoom = this.zoomLevel();
    const panX = this.zoomPanX();
    const panY = this.zoomPanY();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    if (zoom > 1) {
      ctx.translate(panX, panY);
      ctx.scale(zoom, zoom);
    }

    if (this.artBuilderOpen()) {
      const draftElements = this.artDraftElements();
      const draftSources = this.buildArtDraftImageSourcesMap(draftElements);
      renderMultiElementComposition(
        ctx,
        this.baseImage,
        width,
        height,
        draftElements,
        draftSources,
        this.productRotation(),
        this.productFlipH(),
        this.productFlipV(),
      );
      const draftSel = this.selectedArtDraftElement();
      if (draftSel) {
        const box = getCustomizationElementBox(ctx, draftSel, width, height, draftSources);
        if (box) {
          this.drawSelectionHandles(ctx, box.cx, box.cy, box.width, box.height, box.rotationRad, false, zoom);
          this.updateFloatingElementToolbar(draftSel, box, canvas);
        } else {
          this.floatingElementToolbar.set(null);
        }
      } else {
        this.floatingElementToolbar.set(null);
      }
      ctx.restore();
      return;
    }

    const imageSources = this.buildImageSourcesMap();
    renderMultiElementComposition(
      ctx,
      this.baseImage,
      width,
      height,
      this.elements(),
      imageSources,
      this.productRotation(),
      this.productFlipH(),
      this.productFlipV(),
    );

    const sel = this.selectedElement();
    if (sel) {
      const box = getCustomizationElementBox(ctx, sel, width, height, imageSources);
      if (box) {
        this.drawSelectionHandles(ctx, box.cx, box.cy, box.width, box.height, box.rotationRad, true, zoom);
        this.updateFloatingElementToolbar(sel, box, canvas);
      } else {
        this.floatingElementToolbar.set(null);
      }
    } else {
      this.floatingElementToolbar.set(null);
    }
    ctx.restore();
  }

  private updateFloatingElementToolbar(
    el: CustomizationElement,
    box: { cx: number; cy: number; width: number; height: number },
    canvas: HTMLCanvasElement,
  ): void {
    const displayW = canvas.clientWidth || canvas.width;
    const displayH = canvas.clientHeight || canvas.height;
    const scaleX = displayW / Math.max(1, canvas.width);
    const scaleY = displayH / Math.max(1, canvas.height);

    const zoom = this.zoomLevel();
    const panX = this.zoomPanX();
    const panY = this.zoomPanY();

    const cssCx = (box.cx * zoom + panX) * scaleX;
    const cssTop = ((box.cy - box.height / 2) * zoom + panY) * scaleY;
    const cssBottom = ((box.cy + box.height / 2) * zoom + panY) * scaleY;

    const toolbarHeight = 42;
    const halfToolbarW = Math.min(138, Math.max(80, displayW / 2 - 8));
    const left = Math.max(halfToolbarW + 6, Math.min(displayW - halfToolbarW - 6, cssCx));
    const preferBelow = cssBottom + 12 + toolbarHeight <= displayH;
    const rawTop = preferBelow ? cssBottom + 12 : cssTop - toolbarHeight - 12;
    const top = Math.max(6, Math.min(displayH - toolbarHeight - 6, rawTop));

    this.floatingElementToolbar.set({
      type: el.type,
      left: Math.round(left),
      top: Math.round(top),
      color: el.color || '#111827',
      fontFamily: el.fontFamily || DEFAULT_TEXT_FONT,
      whiteBgActive: el.type === 'IMAGE' && resolveWhiteBgMode(el.whiteBgMode, el.removeWhiteBg) !== 'NONE',
      leadingIcon: normalizeTextLeadingIcon(el.leadingIcon),
      showIconPicker:
        el.type === 'TEXT' &&
        (el.id === FOLHINHA_ART_ELEMENT_IDS.phone || normalizeTextLeadingIcon(el.leadingIcon) !== 'NONE'),
    });
  }

  private drawSelectionHandles(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    width: number,
    height: number,
    rotationRad: number,
    includeRotateHandle = true,
    zoom = 1,
  ): void {
    const inv = 1 / Math.max(1, zoom);
    const halfW = width / 2;
    const halfH = height / 2;
    const rotOffset = ROTATE_HANDLE_OFFSET * inv;
    const cornerRadius = (HANDLE_RADIUS - 1) * inv;
    const rotateRadius = HANDLE_RADIUS * inv;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotationRad);

    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.5 * inv;
    ctx.setLineDash([5 * inv, 4 * inv]);
    ctx.strokeRect(-halfW, -halfH, width, height);
    ctx.setLineDash([]);

    if (includeRotateHandle) {
      ctx.beginPath();
      ctx.moveTo(0, -halfH);
      ctx.lineTo(0, -(halfH + rotOffset));
      ctx.stroke();
    }

    const corners = [
      { x: -halfW, y: -halfH },
      { x: halfW, y: -halfH },
      { x: halfW, y: halfH },
      { x: -halfW, y: halfH },
    ];
    for (const c of corners) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, cornerRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2 * inv;
      ctx.stroke();
    }

    if (includeRotateHandle) {
      ctx.beginPath();
      ctx.arc(0, -(halfH + rotOffset), rotateRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#2563eb';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * inv;
      ctx.stroke();
    }

    ctx.restore();
  }

  private beginDrag(
    event: PointerEvent,
    canvas: HTMLCanvasElement,
    mode: 'move' | 'scale' | 'rotate',
    pt: { x: number; y: number },
    el: CustomizationElement,
    box: { cx: number; cy: number },
  ): void {
    this.dragMode = mode;
    this.activePointerId = event.pointerId;
    this.artDraftDragMoved = false;
    this.dragStartX = pt.x;
    this.dragStartY = pt.y;
    this.dragStartPosX = el.posX;
    this.dragStartPosY = el.posY;
    this.dragStartScale = el.scale ?? DEFAULT_LOGO_TRANSFORM.scale;
    this.dragStartFontSize = el.fontSize ?? 0.055;
    this.dragStartRotation = el.rotation ?? 0;
    this.dragStartDistance = Math.hypot(pt.x - box.cx, pt.y - box.cy);
    this.dragStartAngle = Math.atan2(pt.y - box.cy, pt.x - box.cx);
    canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  private beginPan(event: PointerEvent, canvas: HTMLCanvasElement): void {
    const vp = this.getCanvasViewportPoint(event, canvas);
    this.dragMode = 'pan';
    this.activePointerId = event.pointerId;
    this.panStartCursorX = vp.x;
    this.panStartCursorY = vp.y;
    this.panStartOffsetX = this.zoomPanX();
    this.panStartOffsetY = this.zoomPanY();
    this.panMoved = false;
    canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  private getCanvasViewportPoint(event: PointerEvent, canvas: HTMLCanvasElement): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  private getCanvasPoint(event: PointerEvent, canvas: HTMLCanvasElement): { x: number; y: number } {
    const vp = this.getCanvasViewportPoint(event, canvas);
    const zoom = Math.max(1, this.zoomLevel());
    return {
      x: (vp.x - this.zoomPanX()) / zoom,
      y: (vp.y - this.zoomPanY()) / zoom,
    };
  }

  private toLocalCoords(x: number, y: number, cx: number, cy: number, rotationRad: number): { x: number; y: number } {
    const dx = x - cx;
    const dy = y - cy;
    const cos = Math.cos(-rotationRad);
    const sin = Math.sin(-rotationRad);
    return {
      x: dx * cos - dy * sin,
      y: dx * sin + dy * cos,
    };
  }

  private cleanupObjectUrls(): void {
    for (const url of this.tempObjectUrls) {
      URL.revokeObjectURL(url);
    }
    this.tempObjectUrls = [];
  }
}
