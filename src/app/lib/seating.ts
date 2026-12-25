// SeatMaster seating algorithm (simple version).
// The classroom is a grid of desks: `rows` x `cols`. Row 0 is the front.
// Approach: "shuffle and retry".
//   1. Put locked students in their seats.
//   2. Put front-row students in random front-row seats.
//   3. Put everyone else in random remaining seats.
//   4. If any keep-apart pair ended up next to each other, start over.


export type Seat = { row: number; col: number };

export type Constraints = {
  keepApart?: [string, string][];
  frontRow?: string[];
  locked?: { student: string; row: number; col: number }[];
};

export type SeatingInput = {
  students: string[];
  rows: number;
  cols: number;
  constraints?: Constraints;
};

// chart[row][col] = student name, or null for an empty desk
export type SeatingChart = (string | null)[][];

export type SeatingResult =
  | { ok: true; chart: SeatingChart }
  | { ok: false; error: string };

const MAX_ATTEMPTS = 1000;

// Fisher–Yates shuffle: unbiased random order, returns a new array
export function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Two seats are "next to each other" if they touch left/right or front/back
export function areNeighbors(a: Seat, b: Seat): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

export function generateSeating(input: SeatingInput): SeatingResult {
  const { rows, cols } = input;
  const c = input.constraints ?? {};
  const students = input.students.map((s) => s.trim()).filter(Boolean);
  const keepApart = c.keepApart ?? [];
  const frontRow = c.frontRow ?? [];
  const locked = c.locked ?? [];

  // 1. Validate input so errors are clear to the teacher 
  if (rows < 1 || cols < 1) return { ok: false, error: "Rows and columns must be at least 1." };
  if (new Set(students).size !== students.length)
    return { ok: false, error: "Student names must be unique." };
  if (students.length > rows * cols)
    return { ok: false, error: `${students.length} students but only ${rows * cols} desks.` };

  const known = new Set(students);
  const named = [...keepApart.flat(), ...frontRow, ...locked.map((l) => l.student)];
  const unknown = named.find((n) => !known.has(n));
  if (unknown) return { ok: false, error: `"${unknown}" is in a constraint but not in the class list.` };

  for (const l of locked) {
    if (l.row < 0 || l.row >= rows || l.col < 0 || l.col >= cols)
      return { ok: false, error: `${l.student} is locked to a seat outside the room.` };
  }

  const lockedNames = new Set(locked.map((l) => l.student));
  const frontNames = frontRow.filter((s) => !lockedNames.has(s));
  const others = students.filter((s) => !lockedNames.has(s) && !frontNames.includes(s));

  //  2. Try random charts until one follows every rule 
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const chart: SeatingChart = Array.from({ length: rows }, () => Array(cols).fill(null));
    const seatOf = new Map<string, Seat>();
    const sit = (student: string, seat: Seat) => {
      chart[seat.row][seat.col] = student;
      seatOf.set(student, seat);
    };
    const isFree = (seat: Seat) => chart[seat.row][seat.col] === null;

    // a. Locked students go exactly where the teacher said
    for (const l of locked) sit(l.student, { row: l.row, col: l.col });

    // b. Front-row students take random free seats in row 0
    const frontSeats = shuffle(
      Array.from({ length: cols }, (_, col) => ({ row: 0, col })).filter(isFree),
    );
    if (frontSeats.length < frontNames.length)
      return { ok: false, error: "Not enough front-row desks for the front-row students." };
    shuffle(frontNames).forEach((s, i) => sit(s, frontSeats[i]));

    // c. Everyone else takes random free seats anywhere
    const allSeats: Seat[] = [];
    for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) allSeats.push({ row: r, col });
    const freeSeats = shuffle(allSeats.filter(isFree));
    shuffle(others).forEach((s, i) => sit(s, freeSeats[i]));

    // d. Check keep-apart rules. If all pass, we're done.
    const broken = keepApart.some(([a, b]) => areNeighbors(seatOf.get(a)!, seatOf.get(b)!));
    if (!broken) return { ok: true, chart };
    // Otherwise loop and try a fresh random chart.
  }

  return {
    ok: false,
    error: `Couldn't find a valid chart in ${MAX_ATTEMPTS} tries. Try loosening some constraints.`,
  };
}