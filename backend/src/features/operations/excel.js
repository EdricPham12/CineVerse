import { zipSync, strToU8 } from "fflate";
const escape = (value) =>
  String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(
      /[<>&"']/g,
      (c) =>
        ({
          "<": "&lt;",
          ">": "&gt;",
          "&": "&amp;",
          '"': "&quot;",
          "'": "&apos;",
        })[c],
    );
const column = (i) => {
  let s = "";
  for (i++; i; i = Math.floor((i - 1) / 26))
    s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};
// Minimal OOXML workbook. Strings are inline text, never Excel formulas; no parsing of uploaded archives.
export function excelWorkbook(tables) {
  const headers = {
    gross: "Đã thu (₫)",
    refunds: "Đã hoàn (₫)",
    revenue: "Doanh thu ròng (₫)",
    snackRevenue: "Bắp nước trước giảm/hoàn (₫)",
    tickets: "Vé hiệu lực",
    orders: "Đơn thanh toán",
    date: "Ngày",
    title: "Phim",
    id: "Mã",
    room: "Phòng",
    startAt: "Suất chiếu",
    capacity: "Số ghế",
    sold: "Ghế đã bán",
    rate: "Tỷ lệ lấp đầy (%)",
  };
  const xmlns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    rels =
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    zip = {};
  const add = (name, xml) =>
    (zip[name] = strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + xml,
    ));
  add(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
  );
  add(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  );
  add(
    "xl/workbook.xml",
    `<workbook xmlns="${xmlns}" xmlns:r="${rels}"><sheets>${tables.map(([name], i) => `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
  );
  add(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rels}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="styles" Type="${rels}/styles" Target="styles.xml"/></Relationships>`,
  );
  add(
    "xl/styles.xml",
    `<styleSheet xmlns="${xmlns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF192131"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  );
  tables.forEach(([name, rows], i) => {
    const keys = Object.keys(rows[0] || { message: "" }),
      data = [
        keys.map((k) => headers[k] || k),
        ...rows.map((r) => keys.map((k) => r[k])),
      ],
      end = column(keys.length - 1);
    const cells = data
      .map(
        (row, index) =>
          `<row r="${index + 1}">${row.map((v, c) => `<c r="${column(c)}${index + 1}" ${index === 0 ? 's="1" ' : ""}${typeof v === "number" && Number.isFinite(v) ? `t="n"><v>${v}</v>` : `t="inlineStr"><is><t xml:space="preserve">${escape(v)}</t></is>`}</c>`).join("")}</row>`,
      )
      .join("");
    add(
      `xl/worksheets/sheet${i + 1}.xml`,
      `<worksheet xmlns="${xmlns}"><dimension ref="A1:${end}${data.length}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${keys.length}" width="25" customWidth="1"/></cols><sheetData>${cells}</sheetData><autoFilter ref="A1:${end}${data.length}"/></worksheet>`,
    );
  });
  return Buffer.from(zipSync(zip, { level: 6 }));
}
