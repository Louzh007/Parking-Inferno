export const seafront = [-11, -6, -1.95, 5.4, 10];
export const trees = [
  ...seafront.map(x => [x, -12.05]),
  ...[-12.1, 12.1].flatMap(x => [-6, 0, 8].map(z => [x, z])),
  ...[-7, 1, 8].map(x => [x, 12]),
];
