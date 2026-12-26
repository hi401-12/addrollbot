const { parentPort, workerData } = require("node:worker_threads");
const writeXlsxFile = require("write-excel-file/node");

const { nicknameLabel } = require("../dashboard/lib/attendance.mjs");
const { report, today, records, dates } = workerData;
const annual = report.scope === "annual";
const issued = new Set(dates.map(({ day }) => day));
const period = annual
  ? report.year + "年度　" + report.year + "/04/01 ～ " + today.replaceAll("-", "/")
  : report.day.replaceAll("-", "/");

// Explicit text cells preserve leading zeroes and never interpret names as formulas.
const text = (value) => ({ type: String, value, align: "left" });
const number = (value, format = "#,##0") => ({ type: Number, value, format, align: "center" });
// Excel dates are timezone-free. Encode the JST wall clock, not the host timezone.
const date = (value, format) => ({ type: Date, value: new Date(value + "Z"), format, align: "center" });

function sheet(name, note, headings, widths, rows, fixed) {
  const banner = (value, color, background, size) => [
    {
      ...text(value),
      columnSpan: 5,
      height: 28,
      fontWeight: "bold",
      fontSize: size,
      textColor: color,
      backgroundColor: background,
      alignVertical: "center",
      indent: 1,
    },
    null,
    null,
    null,
    null,
  ];
  return {
    sheet: name,
    orientation: "landscape",
    stickyRowsCount: 3,
    stickyColumnsCount: fixed,
    columns: widths.map((width) => ({ width })),
    ...(rows.length
      ? {
          autoFilter: {
            from: { row: 3, column: 1 },
            to: { row: rows.length + 3, column: headings.length },
          },
        }
      : {}),
    data: [
      banner(name + "　｜　" + period, "#FFFFFF", "#292653", 14),
      banner(note, "#34426D", "#EBEDFC", 10),
      headings.map((value) => ({
        value,
        height: 24,
        align: "center",
        alignVertical: "center",
        fontWeight: "bold",
        textColor: "#FFFFFF",
        backgroundColor: value.endsWith("※") ? "#626979" : "#5549AD",
      })),
      ...rows,
    ],
  };
}

// Discord IDs exceed Excel's numeric precision. Keep both fields as text.
function accountCells(row) {
  return [{ ...text(row?.userId ?? "未連携"), format: "@" }, text(nicknameLabel(row))];
}

function details() {
  const rows = records.map((r) => [
    date(r.day, "yyyy/mm/dd"),
    { ...text(r.studentNumber), format: "@", height: 18, align: "center" },
    ...accountCells(r),
    date(r.registeredAt.slice(0, 19), "yyyy/mm/dd hh:mm:ss"),
    {
      value: r.method === "code" ? "コード" : "手動",
      align: "center",
      textColor: r.method === "code" ? "#136C62" : "#6546A9",
    },
  ]);
  const manual = records.filter((r) => r.method === "manual").length;
  const count = annual ? "延べ " + rows.length + " 件" : "出席 " + rows.length + " 人";
  return sheet(
    annual ? "出席明細" : "日別出席リスト",
    count + "　｜　コード " + (rows.length - manual) + " 件　・　手動 " + manual + " 件　｜　日本時間",
    ["出席日", "学籍番号", "DiscordアカウントID", "サーバーニックネーム", "登録日時（日本時間）", "登録方法"],
    [17, 15, 28, 36, 29, 15],
    rows,
    2,
  );
}

function summary() {
  const students = new Map();
  const days = new Set(issued);
  for (const r of records) {
    days.add(r.day);
    if (!students.has(r.studentNumber)) students.set(r.studentNumber, { days: new Set(), counted: 0 });
    const student = students.get(r.studentNumber);
    student.days.add(r.day);
    if (issued.has(r.day)) student.counted++;
    // Sorted by attendance day. Keep ID and nickname from the same linked record.
    if (r.userId) student.account = r;
  }
  const columns = [...days].sort();
  const rows = [...students.keys()].sort().map((id) => {
    const student = students.get(id);
    return [
      { ...text(id), format: "@", height: 18, align: "center" },
      ...accountCells(student.account),
      number(student.days.size),
      number(student.counted),
      issued.size
        ? { ...number(student.counted / issued.size, "0.0%"), fontWeight: "bold", textColor: "#136C62" }
        : "—",
      ...columns.map((day) =>
        student.days.has(day)
          ? {
              value: "○",
              align: "center",
              backgroundColor: issued.has(day) ? "#DCF5EE" : "#EFEFF5",
            }
          : null,
      ),
    ];
  });
  const labels = columns.map((day) => day.slice(5).replace("-", "/") + (issued.has(day) ? "" : "※"));
  const note =
    "実人数 " +
    students.size +
    " 人　｜　出席率 ＝ 発行日の出席回数 ÷ コード発行日数（" +
    issued.size +
    " 日）　｜　※ 未発行日（率の対象外）";
  return sheet(
    "年度集計",
    note,
    ["学籍番号", "DiscordアカウントID（直近）", "サーバーニックネーム（直近）", "出席回数", "発行日の出席回数", "出席率", ...labels],
    [16, 34, 38, 16, 23, 15, ...columns.map(() => 13)],
    rows,
    2,
  );
}

const sheets = annual ? [summary(), details()] : [details()];
writeXlsxFile(sheets, { fontFamily: "Yu Gothic", fontSize: 11 })
  .toArrayBuffer()
  .then((bytes) => parentPort.postMessage(bytes, [bytes]));
