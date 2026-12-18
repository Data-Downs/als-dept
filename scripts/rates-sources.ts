/**
 * Reads benefit rates and local costs out of the tables government publishes.
 * Nothing here touches the network; scripts/refresh-rates.ts does the fetching.
 */
import { unzipSync, strFromU8 } from "fflate";
import { XMLParser } from "fast-xml-parser";
import type { BenefitRates } from "../packages/schemas/src/benefit-rates";
import type { ByHomeSize, LocalCostTables } from "../packages/schemas/src/local-cost-tables";

const decode = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;| /g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&pound;/g, "£")
    .replace(/&#39;|&rsquo;|’/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const amount = (text: string | undefined): number => Number(String(text ?? "").replace(/[£,]/g, ""));
const pounds = (value: number) => Math.round(value * 100) / 100;

// ── DWP "Benefit and pension rates" ──

interface RateRow {
  section: string;
  subsection: string;
  group: string;
  label: string;
  value: number;
}

/** Every table row of the document, with the headings it sits under and its figure for the year. */
export function rateRows(body: string, taxYear: string): RateRow[] {
  const startYear = Number(taxYear.slice(0, 4));
  const column = `Rates ${startYear}/${String((startYear + 1) % 100).padStart(2, "0")}`;
  const rows: RateRow[] = [];
  let section = "";
  let subsection = "";
  let group = "";
  let columnIndex = -1;
  for (const [, tag, heading, tableRow] of body.matchAll(
    /<(h[23])[^>]*>([\s\S]*?)<\/\1>|<tr[^>]*>([\s\S]*?)<\/tr>/g,
  )) {
    if (tag === "h2") {
      section = decode(heading);
      subsection = "";
    } else if (tag === "h3") {
      subsection = decode(heading);
    } else {
      const cells = [...tableRow.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) =>
        decode(cell[1]),
      );
      if (cells.some((cell) => cell.startsWith("Rates "))) {
        group = cells[0];
        columnIndex = cells.indexOf(column);
      } else if (columnIndex > 0) {
        rows.push({ section, subsection, group, label: cells[0], value: amount(cells[columnIndex]) });
      }
    }
  }
  return rows;
}

type DwpRates = Omit<BenefitRates, "source" | "readOn" | "childBenefitWeekly" | "asylumSupportWeekly">;

export function benefitRatesFromDwp(body: string, taxYear: string): DwpRates {
  const rows = rateRows(body, taxYear);
  const find = (section: string, group: string | null, label: string, subsection = "") => {
    const row = rows.find(
      (candidate) =>
        candidate.section.startsWith(section) &&
        candidate.subsection.startsWith(subsection) &&
        (group === null || candidate.group === group) &&
        candidate.label.startsWith(label),
    );
    if (!row || !Number.isFinite(row.value)) {
      throw new Error(
        `No ${taxYear} figure for "${label}" under "${section}"${group ? ` / "${group}"` : ""} in the DWP rates document`,
      );
    }
    return row.value;
  };

  const uc = "Universal Credit";
  const esa = "Employment and Support Allowance";
  const contributory = "Contributory";
  const pip = "Personal Independence Payment";
  const perChild = find(uc, "Child amounts", "First child (born on or after 6 April 2017");
  const esaAged25OrOver = find(esa, "Single", "25 or over", contributory);
  return {
    universalCreditMonthly: {
      singleUnder25: find(uc, "Single", "Single under 25"),
      single25OrOver: find(uc, "Single", "Single 25 or over"),
      coupleBothUnder25: find(uc, "Couple", "Joint claimants both under 25"),
      coupleEither25OrOver: find(uc, "Couple", "Joint claimants, one or both 25 or over"),
      perChild,
      firstChildBornBeforeApril2017Extra: pounds(
        find(uc, "Child amounts", "First child (born prior to 6 April 2017)") - perChild,
      ),
    },
    statePensionWeekly: {
      newFull: find("State Pension", "New State Pension", "Full rate"),
      basicFull: find("State Pension", "Old State Pension", "Category A or B basic pension"),
    },
    pensionCreditWeeklyGuarantee: {
      single: find("Pension Credit", "Standard minimum guarantee", "Single"),
      couple: find("Pension Credit", "Standard minimum guarantee", "Couple"),
    },
    pipWeekly: {
      dailyLiving: {
        standard: find(pip, "Daily living component", "Standard"),
        enhanced: find(pip, "Daily living component", "Enhanced"),
      },
      mobility: {
        standard: find(pip, "Mobility component", "Standard"),
        enhanced: find(pip, "Mobility component", "Enhanced"),
      },
    },
    attendanceAllowanceWeekly: {
      lower: find("Attendance Allowance", null, "Lower rate"),
      higher: find("Attendance Allowance", null, "Higher rate"),
    },
    esaWeekly: {
      under25: find(esa, "Single", "Under 25", contributory),
      aged25OrOver: esaAged25OrOver,
      supportGroup: pounds(esaAged25OrOver + find(esa, "Components", "Support", contributory)),
    },
  };
}

// ── GOV.UK guide pages, which state only the rate in force today ──

function quoted(body: string, pattern: RegExp, what: string): number {
  const value = amount(decode(body).match(pattern)?.[1]);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Could not find ${what}`);
  return value;
}

export function childBenefitFrom(guidePart: string): BenefitRates["childBenefitWeekly"] {
  return {
    eldest: quoted(guidePart, /Eldest or only child £([\d.,]+)/, "the Child Benefit rate for an eldest child"),
    additional: quoted(guidePart, /Additional children £([\d.,]+)/, "the Child Benefit rate for additional children"),
  };
}

export function asylumSupportFrom(guidePart: string): BenefitRates["asylumSupportWeekly"] {
  return {
    selfCatered: quoted(guidePart, /You'll usually get £([\d.,]+) for each person/, "the asylum support cash rate"),
    catered: quoted(guidePart, /You'll get £([\d.,]+) for each person in your household instead/, "the asylum support rate where meals are provided"),
  };
}

// ── Spreadsheets ──

type XmlNode = Record<string, unknown>;

const xml = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
});

const tagOf = (node: XmlNode) => Object.keys(node).find((key) => key !== ":@") ?? "";
const childrenOf = (node: XmlNode): XmlNode[] => {
  const value = node[tagOf(node)];
  return Array.isArray(value) ? (value as XmlNode[]) : [];
};
const attributesOf = (node: XmlNode) => (node[":@"] ?? {}) as Record<string, string>;

function descendants(nodes: XmlNode[], tag: string): XmlNode[] {
  return nodes.flatMap((node) =>
    tagOf(node) === tag ? [node] : descendants(childrenOf(node), tag),
  );
}

const textOf = (node: XmlNode): string =>
  tagOf(node) === "#text" ? String(node["#text"]) : childrenOf(node).map(textOf).join("");

/** Each sheet of an .xlsx file as rows keyed by column letter. */
export function sheetsOfXlsx(file: Uint8Array): Record<string, Array<Record<string, string>>> {
  const files = unzipSync(file);
  const read = (name: string) => xml.parse(strFromU8(files[name])) as XmlNode[];
  const sharedStrings = files["xl/sharedStrings.xml"]
    ? descendants(read("xl/sharedStrings.xml"), "si").map((item) =>
        descendants([item], "t").map(textOf).join(""),
      )
    : [];
  const names = descendants(read("xl/workbook.xml"), "sheet").map((sheet) => attributesOf(sheet).name);
  return Object.fromEntries(
    names.map((name, index) => {
      const rows = descendants(read(`xl/worksheets/sheet${index + 1}.xml`), "row").map((row) => {
        const cells: Record<string, string> = {};
        for (const cell of descendants([row], "c")) {
          const { r: reference, t: type } = attributesOf(cell);
          const value = descendants([cell], "v")[0];
          const text = value
            ? type === "s"
              ? sharedStrings[Number(textOf(value))]
              : textOf(value)
            : descendants([cell], "t").map(textOf).join("");
          if (text !== "") cells[reference.replace(/\d+/g, "")] = text;
        }
        return cells;
      });
      return [name, rows.filter((row) => Object.keys(row).length > 0)];
    }),
  );
}

/** Each sheet of an .ods file as rows of cell text. */
export function sheetsOfOds(file: Uint8Array): Record<string, string[][]> {
  const content = xml.parse(strFromU8(unzipSync(file)["content.xml"])) as XmlNode[];
  return Object.fromEntries(
    descendants(content, "table:table").map((table) => {
      const rows = descendants(childrenOf(table), "table:table-row").map((row) => {
        const cells: string[] = [];
        for (const cell of childrenOf(row)) {
          if (!tagOf(cell).endsWith("table-cell")) continue;
          const attributes = attributesOf(cell);
          const repeated = Number(attributes["table:number-columns-repeated"] ?? 1);
          const value =
            attributes["office:value"] ??
            descendants([cell], "text:p").map(textOf).join("");
          if (repeated > 50 && !value) continue;
          for (let i = 0; i < repeated; i++) cells.push(value);
        }
        while (cells.length > 0 && !cells[cells.length - 1]) cells.pop();
        return cells;
      });
      return [attributesOf(table)["table:name"], rows.filter((row) => row.length > 0)];
    }),
  );
}

// ── Local costs ──

const SIZE_COLUMNS = ["B", "C", "D", "E", "F"];

export function rentalAreasFrom(
  sheets: Record<string, Array<Record<string, string>>>,
): LocalCostTables["rentalAreas"] {
  const bySize = (sheet: string) => {
    if (!sheets[sheet]) throw new Error(`The rent tables have no sheet called "${sheet}"`);
    return Object.fromEntries(
      sheets[sheet]
        .filter((row) => row.A && SIZE_COLUMNS.every((column) => Number.isFinite(Number(row[column]))))
        .map((row) => [row.A, SIZE_COLUMNS.map((column) => pounds(Number(row[column]))) as ByHomeSize]),
    );
  };
  const allowances = bySize("Table 4");
  const lowerMarketRents = bySize("Table 2");
  return Object.fromEntries(
    Object.entries(allowances).map(([area, allowanceWeekly]) => {
      if (!lowerMarketRents[area]) throw new Error(`No lower market rent for ${area}`);
      return [area, { allowanceWeekly, lowerMarketRentWeekly: lowerMarketRents[area] }];
    }),
  );
}

const BAND_D_FOR_AREA = "17. Average (Band D 2 adult equivalent) council tax for area";

export function councilsFrom(sheets: Record<string, string[][]>): LocalCostTables["councils"] {
  const rows = sheets.Data_Billing;
  if (!rows) throw new Error('The council tax tables have no sheet called "Data_Billing"');
  const column = rows
    .map((row) => row.findIndex((cell) => cell.startsWith(BAND_D_FOR_AREA)))
    .find((index) => index >= 0);
  if (column === undefined) throw new Error(`The council tax tables have no "${BAND_D_FOR_AREA}" column`);
  return Object.fromEntries(
    rows
      .filter((row) => /^E0\d+$/.test(row[1] ?? ""))
      .map((row) => [row[1], { name: row[2], bandD: pounds(Number(row[column])) }]),
  );
}

// ── Checks before anything is written ──

function numbersIn(value: unknown, path = ""): Array<[string, number]> {
  if (typeof value === "number") return [[path, value]];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) =>
    numbersIn(child, path ? `${path}.${key}` : key),
  );
}

/** Reasons not to trust freshly read benefit rates. Rates rise a little each year and rarely fall. */
export function benefitRateProblems(next: object, lastHeld: object | undefined): string[] {
  const before = new Map(lastHeld ? numbersIn(lastHeld) : []);
  return numbersIn(next).flatMap(([path, value]) => {
    if (!Number.isFinite(value) || value <= 0) return [`${path} is ${value}`];
    const was = before.get(path);
    if (was !== undefined && (value < was * 0.95 || value > was * 1.2)) {
      return [`${path} moved from ${was} to ${value}`];
    }
    return [];
  });
}

export function localCostProblems(
  next: Pick<LocalCostTables, "rentalAreas" | "councils">,
  lastHeld: Pick<LocalCostTables, "rentalAreas" | "councils"> | undefined,
): string[] {
  const problems = numbersIn(next)
    .filter(([, value]) => !Number.isFinite(value) || value <= 0)
    .map(([path, value]) => `${path} is ${value}`);
  for (const key of ["rentalAreas", "councils"] as const) {
    const count = Object.keys(next[key]).length;
    const was = lastHeld ? Object.keys(lastHeld[key]).length : 0;
    if (count === 0 || count < was * 0.95) problems.push(`${key} has ${count} entries, was ${was}`);
  }
  return problems;
}
