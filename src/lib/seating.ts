// SeatMaster seating algorithm:
// The classroom is a grid of desks: `rows` x `cols`. Row 0 is the front.
// Approach: randomized backtracking.
//   - Shuffle so every run gives a different chart.
//   - Place students one at a time, most constrained first.
//   - If a student has no valid seat left, undo the previous choice and try that student's next option ("backtrack").
// Unlike shuffle-and-retry, this always finds a valid chart if one exists.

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

// Fisher–Yates shuffle: unbiased random order, returns a new array.
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Two seats are "next to each other" if they touch left/right or front/back.
export function areNeighbors(a: Seat, b: Seat): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

export function generateSeating(
  input: SeatingInput,
  random: () => number = Math.random,
): SeatingResult {
  const { rows, cols } = input;
  const c = input.constraints ?? {};
  const students = input.students.map((s) => s.trim()).filter(Boolean);

  //  1. Validate input so errors are clear to the teacher 
  if (rows < 1 || cols < 1) return { ok: false, error: "Rows and columns must be at least 1." };
  if (new Set(students).size !== students.length)
    return { ok: false, error: "Student names must be unique." };
  if (students.length > rows * cols)
    return { ok: false, error: `${students.length} students but only ${rows * cols} desks.` };

  const known = new Set(students);
  const named = [
    ...(c.keepApart ?? []).flat(),
    ...(c.frontRow ?? []),
    ...(c.locked ?? []).map((l) => l.student),
  ];
  const unknown = named.find((n) => !known.has(n));
  if (unknown) return { ok: false, error: `"${unknown}" is in a constraint but not in the class list.` };

  //  2. Build lookup tables for fast checks 
  // apart.get("Ana") = set of students Ana must not sit next to
  const apart = new Map<string, Set<string>>();
  for (const [a, b] of c.keepApart ?? []) {
    if (!apart.has(a)) apart.set(a, new Set());
    if (!apart.has(b)) apart.set(b, new Set());
    apart.get(a)!.add(b);
    apart.get(b)!.add(a);
  }
  const front = new Set(c.frontRow ?? []);
  const lockedSeat = new Map<string, Seat>();
  for (const l of c.locked ?? []) {
    if (l.row < 0 || l.row >= rows || l.col < 0 || l.col >= cols)
      return { ok: false, error: `${l.student} is locked to a seat outside the room.` };
    lockedSeat.set(l.student, { row: l.row, col: l.col });
  }

  const allSeats: Seat[] = [];
  for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) allSeats.push({ row: r, col });

  //  3. Order students: most constrained first 
  const difficulty = (s: string) =>
    (lockedSeat.has(s) ? 1000 : 0) + (front.has(s) ? 100 : 0) + (apart.get(s)?.size ?? 0);
  const order = shuffle(students, random).sort((a, b) => difficulty(b) - difficulty(a));

  //  4. Backtracking search 
  const chart: SeatingChart = Array.from({ length: rows }, () => Array(cols).fill(null));
  const seatOf = new Map<string, Seat>();
  let steps = 0;
  const MAX_STEPS = 200_000; // safety valve so impossible inputs can't freeze the server

  // Which seats can the student take right now
  function candidates(student: string): Seat[] {
    const locked = lockedSeat.get(student);
    const pool = locked ? [locked] : shuffle(allSeats, random);
    return pool.filter((seat) => {
      if (chart[seat.row][seat.col] !== null) return false; // taken
      if (front.has(student) && seat.row !== 0) return false; // must be front
      for (const other of apart.get(student) ?? []) {
        const theirs = seatOf.get(other);
        if (theirs && areNeighbors(seat, theirs)) return false; // too close
      }
      return true;
    });
  }

  function place(i: number): boolean {
    if (i === order.length) return true; // everyone seated
    if (++steps > MAX_STEPS) return false;
    const student = order[i];
    for (const seat of candidates(student)) {
      chart[seat.row][seat.col] = student; // try it
      seatOf.set(student, seat);
      if (place(i + 1)) return true;
      chart[seat.row][seat.col] = null; // didn't work out: undo
      seatOf.delete(student);
    }
    return false; // no seat works, so the caller tries its next option
  }

  if (!place(0)) {
    return {
      ok: false,
      error:
        steps > MAX_STEPS
          ? "Couldn't find a valid chart in time. Try loosening some constraints."
          : "No seating chart satisfies all the constraints. Try removing one.",
    };
  }
  return { ok: true, chart };
}