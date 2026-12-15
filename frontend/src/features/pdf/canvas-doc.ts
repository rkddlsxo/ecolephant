import { A4, buildPdf, type PdfPage } from './pdf';

/** A4 캔버스 페이지에 리포트를 그리는 공용 도구. 각 페이지는 JPEG로 PDF에 담긴다. */
export const SCALE = 2; // 1pt = 2px → 약 144dpi
export const MARGIN = 40;
export const CONTENT_W = A4.width - MARGIN * 2;
export const FOOTER_Y = A4.height - 28;

export const color = {
  ink: '#002162',
  primary: '#346db3',
  muted: '#5d6b85',
  faint: '#8b97ad',
  line: '#e1e8f3',
  soft: '#eef3fb',
  tint: '#e4effe',
  /** 페이지 바탕(화면의 하늘색 틀을 인쇄용으로 옅게) */
  page: '#eef4fc',
  card: '#ffffff',
  normal: '#3dbb8a',
  caution: '#f4b740',
  high: '#f07878',
  unknown: '#c4c8cd',
};

/** 카드 안쪽 여백: 카드는 본문 폭보다 이만큼 바깥으로 나온다 */
export const CARD_PAD = 16;
const CARD_RADIUS = 18;

let mascot: HTMLImageElement | null = null;
async function loadMascot() {
  if (mascot) return mascot;
  try {
    const image = new Image();
    image.src = '/mascot.png';
    await image.decode();
    mascot = image;
  } catch {
    mascot = null;
  }
  return mascot;
}

function fontFamily() {
  return getComputedStyle(document.documentElement).fontFamily || 'sans-serif';
}

export class Pages {
  readonly canvases: HTMLCanvasElement[] = [];
  ctx!: CanvasRenderingContext2D;
  y = 0;
  private readonly family = fontFamily();
  /** 그리는 중인 카드의 시작 y (없으면 null). 페이지가 넘어가면 나눠서 그린다. */
  private cardTop: number | null = null;
  constructor(private readonly title: string) {
    this.add();
  }
  add() {
    const open = this.cardTop !== null;
    if (open) this.closeCard();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(A4.width * SCALE);
    canvas.height = Math.round(A4.height * SCALE);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('캔버스를 사용할 수 없습니다.');
    ctx.scale(SCALE, SCALE);
    ctx.textBaseline = 'alphabetic';
    this.canvases.push(canvas);
    this.ctx = ctx;
    this.y = MARGIN;
    this.pageHeader();
    if (open) this.openCard();
  }
  /**
   * 하얀 카드 시작. 카드는 내용을 다 그린 뒤 그 뒤에 깔아서(destination-over) 높이를 몰라도 된다.
   * 열린 카드가 있으면 먼저 닫는다.
   */
  openCard() {
    if (this.cardTop !== null) this.closeCard();
    this.cardTop = this.y;
    this.y += CARD_PAD;
  }
  closeCard() {
    if (this.cardTop === null) return;
    const top = this.cardTop;
    this.cardTop = null;
    const bottom = Math.min(this.y + CARD_PAD - 8, FOOTER_Y - 14);
    const ctx = this.ctx;
    // destination-over에서는 먼저 그린 것이 위로 온다: 하얀 면 먼저, 그림자는 그 뒤에
    const card = () => {
      ctx.beginPath();
      ctx.roundRect(MARGIN - CARD_PAD, top, CONTENT_W + CARD_PAD * 2, bottom - top, CARD_RADIUS);
      ctx.fill();
    };
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = color.card;
    card();
    ctx.shadowColor = 'rgba(20, 48, 92, 0.10)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    card();
    ctx.restore();
    this.y = bottom + 14;
  }
  /** 남은 공간이 부족하면 새 페이지. 새 페이지가 생기면 true. */
  ensure(height: number) {
    if (this.y + height <= FOOTER_Y - 16) return false;
    this.add();
    return true;
  }
  font(size: number, weight = 400) {
    this.ctx.font = `${weight} ${size}px ${this.family}`;
  }
  text(
    value: string,
    x: number,
    y: number,
    size: number,
    fill: string,
    weight = 400,
    align: CanvasTextAlign = 'left',
  ) {
    this.font(size, weight);
    this.ctx.fillStyle = fill;
    this.ctx.textAlign = align;
    this.ctx.fillText(value, x, y);
  }
  rect(x: number, y: number, w: number, h: number, fill: string, radius = 0) {
    this.ctx.fillStyle = fill;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, radius);
    this.ctx.fill();
  }
  strokeRect(x: number, y: number, w: number, h: number, stroke: string, radius = 0) {
    this.ctx.strokeStyle = stroke;
    this.ctx.lineWidth = 0.75;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, radius);
    this.ctx.stroke();
  }
  hline(y: number, stroke = color.line, width = 0.75) {
    this.ctx.strokeStyle = stroke;
    this.ctx.lineWidth = width;
    this.ctx.beginPath();
    this.ctx.moveTo(MARGIN, y);
    this.ctx.lineTo(MARGIN + CONTENT_W, y);
    this.ctx.stroke();
  }
  private pageHeader() {
    // 화면 헤더와 같은 줄: 코끼리 · 모끼리 MOKKIRI · 리포트 이름, 오른쪽에 출력 시각
    const top = this.y - 14;
    if (mascot) this.ctx.drawImage(mascot, MARGIN - 4, top, 30, 30);
    this.text('모끼리', MARGIN + 30, top + 20, 13, color.ink, 800);
    this.font(13, 800);
    const brandEnd = MARGIN + 30 + this.ctx.measureText('모끼리').width;
    this.text('MOKKIRI', brandEnd + 5, top + 20, 8, color.primary, 800);
    this.font(8, 800);
    const latinEnd = brandEnd + 5 + this.ctx.measureText('MOKKIRI').width;
    this.text(this.title, latinEnd + 12, top + 20, 9.5, color.muted, 600);
    this.text(
      `${new Date().toLocaleString('ko-KR')} 출력`,
      MARGIN + CONTENT_W,
      top + 20,
      8,
      color.faint,
      400,
      'right',
    );
    this.y = top + 44;
  }
  footers(disclaimer: string) {
    this.closeCard();
    const total = this.canvases.length;
    this.canvases.forEach((canvas, index) => {
      const ctx = canvas.getContext('2d')!;
      this.ctx = ctx;
      // 하늘색 바탕은 맨 마지막에 모든 것 뒤에 깐다
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = color.page;
      ctx.fillRect(0, 0, A4.width, A4.height);
      ctx.restore();
      if (index === total - 1) this.text(disclaimer, MARGIN, FOOTER_Y, 8, color.faint);
      this.text(
        `${index + 1} / ${total}`,
        MARGIN + CONTENT_W,
        FOOTER_Y,
        8,
        color.faint,
        400,
        'right',
      );
    });
  }
}

/** 섹션 = 하얀 카드 하나. 제목을 카드 안 맨 위에 쓴다. */
export function sectionTitle(doc: Pages, title: string) {
  doc.closeCard();
  doc.ensure(70);
  doc.openCard();
  doc.text(title, MARGIN, doc.y + 12, 14, color.ink, 800);
  doc.y += 30;
}

/** 표 머리: 옅은 파랑 둥근 띠 */
export function tableHead(doc: Pages, height: number) {
  doc.rect(MARGIN, doc.y, CONTENT_W, height, color.soft, height / 2);
}

/** 범례용 동그라미 */
export function dot(doc: Pages, x: number, y: number, fill: string, r = 3.5) {
  doc.ctx.fillStyle = fill;
  doc.ctx.beginPath();
  doc.ctx.arc(x + r, y, r, 0, Math.PI * 2);
  doc.ctx.fill();
}

export function chip(doc: Pages, label: string, x: number, y: number, fill: string, ink: string) {
  doc.font(9, 600);
  const w = doc.ctx.measureText(label).width + 14;
  doc.rect(x, y - 11, w, 16, fill, 8);
  doc.text(label, x + 7, y + 1, 9, ink, 600);
  return w;
}

async function toJpeg(canvas: HTMLCanvasElement): Promise<PdfPage> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.92),
  );
  if (!blob) throw new Error('PDF 페이지를 만들지 못했습니다.');
  return {
    jpeg: new Uint8Array(await blob.arrayBuffer()),
    width: canvas.width,
    height: canvas.height,
  };
}

export const DISCLAIMER = '자세 습관을 돌아보기 위한 참고 자료이며, 의료 진단을 대신하지 않아요.';

export async function startDocument(title: string) {
  await document.fonts?.ready;
  await loadMascot();
  return new Pages(title);
}

export async function finishDocument(doc: Pages): Promise<Blob> {
  doc.footers(DISCLAIMER);
  const pages: PdfPage[] = [];
  for (const canvas of doc.canvases) pages.push(await toJpeg(canvas));
  return buildPdf(pages);
}
