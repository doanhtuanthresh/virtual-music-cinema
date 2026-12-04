export interface SeatPosition {
  seatId: string;
  row: string;
  number: number;
  position: [number, number, number];
}

const ROWS = ['A', 'B', 'C', 'D'];
const ROW_Z = [-4.0, -1.2, 1.6, 4.4];
const ROW_Y = [0.25, 0.65, 1.05, 1.45];

export const CINEMA_SEAT_POSITIONS: SeatPosition[] = (() => {
  const list: SeatPosition[] = [];
  ROWS.forEach((row, rIdx) => {
    for (let num = 1; num <= 10; num++) {
      // 1..5 on left (-5.8 to -1.6), 6..10 on right (1.6 to 5.8)
      const x = num <= 5 ? -5.8 + (num - 1) * 1.05 : 1.6 + (num - 6) * 1.05;
      list.push({
        seatId: `${row}${num}`,
        row,
        number: num,
        position: [x, ROW_Y[rIdx], ROW_Z[rIdx]],
      });
    }
  });
  return list;
})();

export const SEAT_POSITION_MAP = new Map<string, SeatPosition>(
  CINEMA_SEAT_POSITIONS.map((s) => [s.seatId, s])
);
