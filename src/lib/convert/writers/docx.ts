import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import type { IRBlock, IRTable } from "kordoc";

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];

const DEFAULT_FONT = "맑은 고딕";
const BORDER = { style: BorderStyle.SINGLE, size: 4, color: "808080" };

type Child = Paragraph | Table;

function runs(text: string, style?: IRBlock["style"]): ParagraphChild[] {
  const lines = text.split("\n");
  return lines.map(
    (line, i) =>
      new TextRun({
        text: line,
        bold: style?.bold,
        italics: style?.italic,
        // kordoc fontSize는 pt, docx size는 half-point
        size: style?.fontSize ? Math.round(style.fontSize * 2) : undefined,
        font: style?.fontName ? { eastAsia: style.fontName, ascii: style.fontName } : undefined,
        break: i > 0 ? 1 : undefined,
      }),
  );
}

function paragraph(block: IRBlock): Paragraph {
  return new Paragraph({ children: runs(block.text ?? "", block.style) });
}

/**
 * kordoc IRTable은 병합 영역 아래 자리에도 빈 1x1 셀을 채운 완전 격자다.
 * 병합 시작 셀만 내보내고 덮인 자리는 건너뛴다.
 */
function table(t: IRTable): Table {
  const covered = new Set<string>();
  const rows: TableRow[] = [];

  t.cells.forEach((row, r) => {
    const cells: TableCell[] = [];
    row.forEach((cell, c) => {
      if (covered.has(`${r}:${c}`)) return;
      const colSpan = Math.max(1, cell.colSpan || 1);
      const rowSpan = Math.max(1, cell.rowSpan || 1);
      for (let dr = 0; dr < rowSpan; dr++) {
        for (let dc = 0; dc < colSpan; dc++) {
          if (dr || dc) covered.add(`${r + dr}:${c + dc}`);
        }
      }
      const inner: Child[] = cell.blocks?.length
        ? blocksToChildren(cell.blocks)
        : [new Paragraph({ children: runs(cell.text ?? "", cell.isHeader ? { bold: true } : undefined) })];
      cells.push(
        new TableCell({
          children: inner.length ? inner : [new Paragraph("")],
          columnSpan: colSpan > 1 ? colSpan : undefined,
          rowSpan: rowSpan > 1 ? rowSpan : undefined,
          borders: { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER },
        }),
      );
    });
    if (cells.length) rows.push(new TableRow({ children: cells, tableHeader: r === 0 && t.hasHeader }));
  });

  return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } });
}

function listItems(block: IRBlock, depth = 0): Paragraph[] {
  const out: Paragraph[] = [];
  const items = block.children?.length ? block.children : [block];
  items.forEach((item, i) => {
    const marker = block.listType === "ordered" ? `${i + 1}. ` : "• ";
    if (item.type === "list") {
      out.push(...listItems(item, depth + 1));
      return;
    }
    out.push(
      new Paragraph({
        indent: { left: 360 * (depth + 1), hanging: 260 },
        children: runs(marker + (item.text ?? ""), item.style),
      }),
    );
    if (item.children?.length) out.push(...listItems({ ...item, type: "list" }, depth + 1));
  });
  return out;
}

export function blocksToChildren(blocks: IRBlock[]): Child[] {
  const out: Child[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case "heading": {
        const level = Math.min(Math.max(block.level ?? 1, 1), 6);
        out.push(new Paragraph({ heading: HEADINGS[level - 1], children: runs(block.text ?? "", block.style) }));
        break;
      }
      case "table":
        if (block.table) {
          out.push(table(block.table));
          out.push(new Paragraph(""));
        }
        break;
      case "list":
        out.push(...listItems(block));
        break;
      case "separator":
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun("―――")] }));
        break;
      case "image":
        // MVP: 이미지는 자리표시로 남긴다(리포트 경고로 알림).
        out.push(new Paragraph({ children: [new TextRun({ text: `[이미지${block.text ? `: ${block.text}` : ""}]`, italics: true, color: "888888" })] }));
        break;
      default:
        if (block.text || block.footnoteText) {
          const p = paragraph(block);
          out.push(p);
          if (block.footnoteText) {
            out.push(new Paragraph({ children: [new TextRun({ text: `※ ${block.footnoteText}`, size: 18, color: "666666" })] }));
          }
        }
    }
  }
  return out;
}

export async function blocksToDocx(blocks: IRBlock[], title?: string): Promise<Uint8Array> {
  const doc = new Document({
    title,
    creator: "HanConvert",
    styles: {
      default: {
        document: { run: { font: { ascii: DEFAULT_FONT, eastAsia: DEFAULT_FONT, hAnsi: DEFAULT_FONT }, size: 20 } },
      },
    },
    sections: [{ children: blocksToChildren(blocks) }],
  });
  const buf = await Packer.toBuffer(doc);
  return new Uint8Array(buf);
}
