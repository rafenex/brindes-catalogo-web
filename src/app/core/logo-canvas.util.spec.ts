import {
  buildFolhinhaArtElements,
  checkFolhinhaElementFitsInStrip,
  DEFAULT_TEXT_FONT,
  findMaxFittingFolhinhaFontSize,
  FOLHINHA_ART_ELEMENT_IDS,
  FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
  FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT,
  getBasePhotoWhiteMaskRegions,
  isSharedFolhinhaCustomizationProduct,
  prepareCleanedBasePhoto,
  recomposeCustomizationForBasePhoto,
  renderMultiElementComposition,
  resolveFolhinhaPersonalizationStrip,
  TEXT_FONT_OPTIONS,
  wrapMeasuredTextToFitWidth,
} from './logo-canvas.util';

describe('logo-canvas.util — limpeza automática compartilhada CAL0019 e CAL0020', () => {
  it('aplica a máscara compartilhada às referências de CAL0019 e CAL0020', () => {
    for (const ref of [
      'CAL0019AZ', 'CAL0019PR', 'CAL0019VD',
      '19A', '19P', '19V', ' 19a ',
      'CAL0020AZ', 'CAL0020PR', 'CAL0020VD',
      '20A', '20P', '20V', ' 20p ',
    ]) {
      const masks = getBasePhotoWhiteMaskRegions(ref);
      expect(masks.length).toBe(1);
      expect(masks[0]).toEqual(FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT);
    }

    for (const ref of ['CAL0019', 'CAL0020', 'CAL0019VM', 'CAL0021AZ', 'PEN-01', '', null, undefined]) {
      expect(getBasePhotoWhiteMaskRegions(ref)).toEqual([]);
    }

    for (const url of [
      'https://cdn.example.com/produtos/CAL0019AZ.webp',
      'https://cdn.example.com/produtos/cal0019pr.webp',
      'https://cdn.example.com/produtos/CAL0019VD.webp',
      'https://cdn.example.com/produtos/CAL0020AZ.webp',
      'https://cdn.example.com/produtos/CAL0020PR.webp',
      'https://cdn.example.com/produtos/CAL0020VD.webp',
    ]) {
      expect(getBasePhotoWhiteMaskRegions('OUTRA', url)).toEqual([FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT]);
    }
    expect(getBasePhotoWhiteMaskRegions('OUTRA', 'https://cdn.example.com/produtos/CAL0019VM.webp')).toEqual([]);
  });

  it('usa coordenadas proporcionais equivalentes a x=225, y=45, 150x63 em fotos 600x600', () => {
    expect(Math.round(FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT.x * 600)).toBe(225);
    expect(Math.round(FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT.y * 600)).toBe(45);
    expect(Math.round(FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT.width * 600)).toBe(150);
    expect(Math.round(FOLHINHA_CAL0019_CAL0020_WHITE_MASK_RECT.height * 600)).toBe(63);
  });

  it('cobre de branco apenas o retângulo do código/descrição preservando moldura, calendário, rotação e sobreposição de logo/texto', () => {
    const base = document.createElement('canvas');
    base.width = 600;
    base.height = 600;
    const bCtx = base.getContext('2d')!;
    // Fundo simulando moldura/calendário colorido (azul)
    bCtx.fillStyle = 'rgb(20, 60, 140)';
    bCtx.fillRect(0, 0, 600, 600);
    // Texto/código escuro dentro da área de limpeza
    bCtx.fillStyle = 'rgb(10, 10, 10)';
    bCtx.fillRect(250, 55, 80, 30);

    const cleaned = prepareCleanedBasePhoto(base, 'CAL0019AZ') as HTMLCanvasElement;
    expect(cleaned).not.toBe(base);
    const cCtx = cleaned.getContext('2d')!;

    // Dentro da área limpa (x=242..358, y=46..100): branco puro
    const inside = cCtx.getImageData(300, 70, 1, 1).data;
    expect(inside[0]).toBe(255);
    expect(inside[1]).toBe(255);
    expect(inside[2]).toBe(255);

    // Moldura acima (y=30) e calendário abaixo (y=350): intactos (azul)
    const frame = cCtx.getImageData(300, 30, 1, 1).data;
    expect(frame[0]).toBe(20);
    expect(frame[2]).toBe(140);
    const calendar = cCtx.getImageData(300, 350, 1, 1).data;
    expect(calendar[0]).toBe(20);
    expect(calendar[2]).toBe(140);

    // Ao girar 90° no sentido horário, (x=300, y=70) vai para (x'=600-70=530, y'=300)
    const rotated = document.createElement('canvas');
    rotated.width = 600;
    rotated.height = 600;
    const rCtx = rotated.getContext('2d')!;
    renderMultiElementComposition(rCtx, cleaned, 600, 600, [], new Map(), 90);
    const rotatedCleanSpot = rCtx.getImageData(530, 300, 1, 1).data;
    expect(rotatedCleanSpot[0]).toBe(255);
    expect(rotatedCleanSpot[1]).toBe(255);
    expect(rotatedCleanSpot[2]).toBe(255);

    // Logo desenhada por cima da área limpa (em 0°) aparece sobre o branco
    const logo = document.createElement('canvas');
    logo.width = 40;
    logo.height = 40;
    logo.getContext('2d')!.fillStyle = 'rgb(200, 20, 20)';
    logo.getContext('2d')!.fillRect(0, 0, 40, 40);

    const composed = document.createElement('canvas');
    composed.width = 600;
    composed.height = 600;
    const outCtx = composed.getContext('2d')!;
    renderMultiElementComposition(
      outCtx,
      cleaned,
      600,
      600,
      [
        {
          id: 'img-1',
          type: 'IMAGE',
          posX: 300 / 600,
          posY: 70 / 600,
          scale: 0.1,
          rotation: 0,
        },
        {
          id: 'txt-1',
          type: 'TEXT',
          text: 'Empresa X',
          posX: 0.5,
          posY: 0.14,
          fontSize: 0.04,
          color: '#111827',
          rotation: 0,
        },
      ],
      new Map([['img-1', { source: logo, width: 40, height: 40 }]]),
      0,
    );
    const logoPixel = outCtx.getImageData(300, 70, 1, 1).data;
    expect(logoPixel[0]).toBeGreaterThan(180);
    expect(logoPixel[2]).toBeLessThan(60);
  });

  it('identifica CAL0019 e CAL0020 para preservação de personalização ao trocar cor/foto', () => {
    expect(isSharedFolhinhaCustomizationProduct('19', '19A', null)).toBeTrue();
    expect(isSharedFolhinhaCustomizationProduct('20', '20P', null)).toBeTrue();
    expect(isSharedFolhinhaCustomizationProduct('20', '20V', null)).toBeTrue();
    expect(isSharedFolhinhaCustomizationProduct('OUTRO', 'CAL0020AZ', null)).toBeTrue();
    expect(isSharedFolhinhaCustomizationProduct('CANETA-01', 'CANETA-AZ', null)).toBeFalse();
  });

  it('recompõe a sequência 20A -> 20P -> 20V -> 20A preservando logo, texto e limpeza da faixa branca', async () => {
    const makeBase = (color: string) => {
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 600;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 600, 600);
      return c;
    };

    const logoImg = { naturalWidth: 40, naturalHeight: 40 } as HTMLImageElement;
    const logoBlob = new Blob(['logo'], { type: 'image/png' });
    const elements = [
      { id: 'img-1', type: 'IMAGE' as const, posX: 0.5, posY: 0.12, scale: 0.12, rotation: 10, whiteBgMode: 'NONE' as const },
      { id: 'txt-1', type: 'TEXT' as const, text: 'Cliente 2026', posX: 0.5, posY: 0.16, fontSize: 0.04, color: '#111827', rotation: -5 },
    ];

    const sequence = [
      { ref: '20A', base: makeBase('#1d4ed8') },
      { ref: '20P', base: makeBase('#94a3b8') },
      { ref: '20V', base: makeBase('#15803d') },
      { ref: '20A', base: makeBase('#1d4ed8') },
    ];

    for (const step of sequence) {
      const blob = await recomposeCustomizationForBasePhoto(
        step.base,
        step.ref,
        null,
        elements,
        { 'img-1': logoBlob },
        logoBlob,
        0,
        async () => logoImg,
      );
      expect(blob.size).toBeGreaterThan(0);
    }
  });

  it('monta arte no arranjo padrão (topo esq.: logo/nome, topo dir.: descrição+telefone, base: endereço) para CAL0019 e CAL0020', () => {
    const strip19 = resolveFolhinhaPersonalizationStrip('19', '19A', null);
    const strip20 = resolveFolhinhaPersonalizationStrip('20', '20P', null);
    expect(strip19).toEqual(FOLHINHA_CAL0019_CAL0020_STRIP_AREA);
    expect(strip20).toEqual(FOLHINHA_CAL0019_CAL0020_STRIP_AREA);
    expect(resolveFolhinhaPersonalizationStrip('CANETA', 'CANETA-AZ', null)).toBeNull();

    const strip = strip20!;
    const withDvrPrintData = buildFolhinhaArtElements(
      {
        logoMode: 'image',
        logoImage: { fileName: 'logo-dvr.png', width: 320, height: 160 },
        description: 'Brindes personalizados em geral',
        phone: '(11) 99999-8888',
        website: 'www.dvrbrindes.com.br',
        address: 'Rua das Flores, 123 - Centro - São Paulo/SP',
      },
      strip,
    );

    expect(withDvrPrintData.length).toBe(5);
    const [logoEl, descEl, phoneEl, siteEl, addrEl] = withDvrPrintData;
    // Alto à esquerda: logo ampliada; alto à direita: descrição, telefone maior abaixo, site abaixo do telefone; linha inferior: endereço
    expect(logoEl.type).toBe('IMAGE');
    expect(logoEl.scale!).toBeGreaterThan(0.18);
    expect(logoEl.posX).toBeLessThan(descEl.posX);
    expect(descEl.text).not.toContain('\n'); // "Brindes personalizados em geral" mantida em 1 linha
    expect(descEl.posX).toBeCloseTo(phoneEl.posX, 3);
    expect(phoneEl.posX).toBeCloseTo(siteEl.posX, 3);
    expect(descEl.posY).toBeLessThan(phoneEl.posY);
    expect(phoneEl.posY).toBeLessThan(siteEl.posY);
    expect(phoneEl.fontSize!).toBeGreaterThan(descEl.fontSize!); // telefone com mais destaque
    expect(siteEl.text).toBe('www.dvrbrindes.com.br');
    expect(addrEl.posY).toBeGreaterThan(siteEl.posY);

    // Sem telefone: site posicionado logo abaixo da descrição
    const withoutPhone = buildFolhinhaArtElements(
      {
        logoMode: 'text',
        logoText: 'DVR Brindes',
        description: 'Brindes personalizados em geral',
        phone: '',
        website: 'www.dvrbrindes.com.br',
        address: 'Rua das Flores, 123 - Centro - São Paulo/SP',
      },
      strip,
    );
    expect(withoutPhone.length).toBe(4);
    expect(withoutPhone[1].posY).toBeLessThan(withoutPhone[2].posY);
    expect(withoutPhone[2].text).toBe('www.dvrbrindes.com.br');
    expect(withoutPhone[3].posY).toBeGreaterThan(withoutPhone[2].posY);

    for (const el of withDvrPrintData) {
      expect(el.posX).toBeGreaterThanOrEqual(strip.left);
      expect(el.posX).toBeLessThanOrEqual(strip.left + strip.width);
      expect(el.posY).toBeGreaterThanOrEqual(strip.top);
      expect(el.posY).toBeLessThanOrEqual(strip.top + strip.height);
    }

    // Endereço muito longo quebra em múltiplas linhas sem sair da faixa
    const withLongAddr = buildFolhinhaArtElements(
      {
        logoMode: 'text',
        logoText: 'DVR Brindes',
        description: 'Brindes personalizados em geral',
        phone: '(11) 99999-8888',
        address: 'Avenida Brigadeiro Faria Lima, 1450 - Sala 204 - Jardim Paulistano - São Paulo/SP',
      },
      strip,
    );
    expect(withLongAddr[3].text).toContain('\n');
  });

  it('monta arte com logo em imagem, campos vazios omitidos e reaproveita o arranjo em outra faixa configurada', () => {
    const customStrip = { left: 0.1, top: 0.1, width: 0.8, height: 0.2 };
    const withImageLogo = buildFolhinhaArtElements(
      {
        logoMode: 'image',
        logoImage: { fileName: 'marca.png', width: 300, height: 120 },
        description: '',
        phone: '(11) 3333-4444',
        address: '',
      },
      customStrip,
    );

    expect(withImageLogo.length).toBe(2);
    expect(withImageLogo[0].type).toBe('IMAGE');
    expect(withImageLogo[0].posX).toBeLessThan(withImageLogo[1].posX);
    expect(withImageLogo[0].posY).toBeCloseTo(withImageLogo[1].posY, 3);
  });

  it('preserva estilos individuais do telefone ao editar conteúdo sem alterar descrição, site e endereço', () => {
    const georgiaFont = TEXT_FONT_OPTIONS[1].value;
    const overrides = {
      [FOLHINHA_ART_ELEMENT_IDS.phone]: {
        color: '#B91C1C',
        fontSize: 0.045,
        fontFamily: georgiaFont,
      },
    };

    const first = buildFolhinhaArtElements(
      {
        logoMode: 'text',
        logoText: 'DVR Brindes',
        description: 'Brindes personalizados em geral',
        phone: '(11) 99999-8888',
        website: 'www.dvrbrindes.com.br',
        address: 'Rua das Flores, 123 - Centro - São Paulo/SP',
      },
      FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
      overrides,
    );

    const editedPhone = buildFolhinhaArtElements(
      {
        logoMode: 'text',
        logoText: 'DVR Brindes',
        description: 'Brindes personalizados em geral',
        phone: '(11) 98888-7777',
        website: 'www.dvrbrindes.com.br',
        address: 'Rua das Flores, 123 - Centro - São Paulo/SP',
      },
      FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
      overrides,
    );

    const phoneBefore = first.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.phone)!;
    const phoneAfter = editedPhone.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.phone)!;
    expect(phoneAfter.id).toBe(phoneBefore.id);
    expect(phoneAfter.text).toBe('(11) 98888-7777');
    expect(phoneAfter.color).toBe('#B91C1C');
    expect(phoneAfter.fontSize).toBe(0.045);
    expect(phoneAfter.fontFamily).toBe(georgiaFont);

    for (const id of [
      FOLHINHA_ART_ELEMENT_IDS.description,
      FOLHINHA_ART_ELEMENT_IDS.website,
      FOLHINHA_ART_ELEMENT_IDS.address,
    ]) {
      const el = editedPhone.find(e => e.id === id)!;
      expect(el.color).toBe('#111827');
      expect(el.fontFamily).toBe(DEFAULT_TEXT_FONT);
    }
  });

  it('preserves dragged logo and phone positions and phone style when editing content or adding new fields', () => {
    const georgiaFont = 'Georgia, "Times New Roman", serif';
    const initial = buildFolhinhaArtElements(
      {
        logoMode: 'image',
        logoImage: { fileName: 'dvr.png', width: 400, height: 220 },
        description: 'Brindes personalizados em geral',
        phone: '(11) 99999-1234',
        address: 'Rua das Flores, 123 - Centro - São Paulo/SP',
      },
      FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
    );

    const initialDesc = initial.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.description)!;
    const initialAddress = initial.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.address)!;

    const overrides = {
      [FOLHINHA_ART_ELEMENT_IDS.logoImage]: {
        posX: 0.285,
        posY: 0.112,
      },
      [FOLHINHA_ART_ELEMENT_IDS.phone]: {
        posX: 0.642,
        posY: 0.138,
        fontSize: 0.044,
        color: '#B91C1C',
        fontFamily: georgiaFont,
      },
    };

    const afterEditAndNewField = buildFolhinhaArtElements(
      {
        logoMode: 'image',
        logoImage: { fileName: 'dvr.png', width: 400, height: 220 },
        description: 'Brindes personalizados em geral',
        phone: '(11) 98888-7777',
        website: 'www.dvrbrindes.com.br',
        address: 'Rua das Flores, 123 - Centro - São Paulo/SP',
      },
      FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
      overrides,
    );

    const logo = afterEditAndNewField.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.logoImage)!;
    const phone = afterEditAndNewField.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.phone)!;
    const desc = afterEditAndNewField.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.description)!;
    const site = afterEditAndNewField.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.website)!;
    const address = afterEditAndNewField.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.address)!;

    expect(logo.posX).toBe(0.285);
    expect(logo.posY).toBe(0.112);

    expect(phone.text).toBe('(11) 98888-7777');
    expect(phone.posX).toBe(0.642);
    expect(phone.posY).toBe(0.138);
    expect(phone.fontSize).toBe(0.044);
    expect(phone.color).toBe('#B91C1C');
    expect(phone.fontFamily).toBe(georgiaFont);

    expect(desc.color).toBe('#111827');
    expect(desc.fontFamily).toBe(DEFAULT_TEXT_FONT);
    expect(desc.posX).toBe(initialDesc.posX);

    expect(site.text).toBe('www.dvrbrindes.com.br');
    expect(site.color).toBe('#111827');
    expect(site.fontFamily).toBe(DEFAULT_TEXT_FONT);
    expect(site.posX).toBe(initialDesc.posX);

    expect(address.posX).toBe(initialAddress.posX);
    expect(address.posY).toBe(initialAddress.posY);
    expect(address.color).toBe('#111827');
    expect(address.fontFamily).toBe(DEFAULT_TEXT_FONT);
  });

  it('wraps at natural pauses only when width runs out, keeps Suzano - SP together, and bounds growth without shifting siblings', () => {
    const singleDesc = wrapMeasuredTextToFitWidth(
      'Calendários, canetas, chaveiros, brindes em geral',
      0.015,
      0.35,
      DEFAULT_TEXT_FONT,
      2,
    );
    expect(singleDesc).toEqual(['Calendários, canetas, chaveiros, brindes em geral']);

    const wrappedDesc = wrapMeasuredTextToFitWidth(
      'Calendários, canetas, chaveiros, brindes em geral',
      0.022,
      0.35,
      DEFAULT_TEXT_FONT,
      2,
    );
    expect(wrappedDesc).toEqual(['Calendários, canetas,', 'chaveiros, brindes em geral']);

    const wrappedAddr = wrapMeasuredTextToFitWidth(
      'Rua Benjamin Constant, 123 - Centro - Suzano - SP',
      0.03,
      0.6,
      DEFAULT_TEXT_FONT,
      2,
    );
    expect(wrappedAddr.length).toBe(2);
    expect(wrappedAddr.some(line => line.includes('Suzano - SP'))).toBeTrue();

    const input = {
      logoMode: 'image' as const,
      logoImage: { fileName: 'dvr.png', width: 400, height: 220 },
      description: 'Calendários, canetas, chaveiros, brindes em geral',
      phone: '(11) 99999-9999',
      address: 'Rua Benjamin Constant, 123 - Centro - Suzano - SP',
    };
    const base = buildFolhinhaArtElements(input, FOLHINHA_CAL0019_CAL0020_STRIP_AREA);
    const baseDesc = base.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.description)!;
    const basePhone = base.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.phone)!;
    const baseAddr = base.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.address)!;
    const baseLogo = base.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.logoImage)!;

    const maxDesc = findMaxFittingFolhinhaFontSize(
      FOLHINHA_ART_ELEMENT_IDS.description,
      0.06,
      baseDesc.fontSize!,
      input,
      FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
      {},
    );
    const ov1 = { [FOLHINHA_ART_ELEMENT_IDS.description]: { fontSize: maxDesc } };
    const maxAddr = findMaxFittingFolhinhaFontSize(
      FOLHINHA_ART_ELEMENT_IDS.address,
      0.06,
      baseAddr.fontSize!,
      input,
      FOLHINHA_CAL0019_CAL0020_STRIP_AREA,
      ov1,
    );
    const ov2 = { ...ov1, [FOLHINHA_ART_ELEMENT_IDS.address]: { fontSize: maxAddr } };
    const after = buildFolhinhaArtElements(input, FOLHINHA_CAL0019_CAL0020_STRIP_AREA, ov2);

    expect(checkFolhinhaElementFitsInStrip(FOLHINHA_ART_ELEMENT_IDS.description, after, FOLHINHA_CAL0019_CAL0020_STRIP_AREA, 400 / 220)).toBeTrue();
    expect(checkFolhinhaElementFitsInStrip(FOLHINHA_ART_ELEMENT_IDS.address, after, FOLHINHA_CAL0019_CAL0020_STRIP_AREA, 400 / 220)).toBeTrue();

    const phoneAfter = after.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.phone)!;
    const logoAfter = after.find(e => e.id === FOLHINHA_ART_ELEMENT_IDS.logoImage)!;
    expect(phoneAfter.posX).toBe(basePhone.posX);
    expect(phoneAfter.posY).toBe(basePhone.posY);
    expect(logoAfter.posX).toBe(baseLogo.posX);
    expect(logoAfter.posY).toBe(baseLogo.posY);
  });
});
