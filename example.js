'use strict';
// Invented data for the example button: two exports in the layout of two brands. Never put real data here: it ends up in a public repository.
globalThis.Example = (() => {
  const noise = (i) => ((i * 7919) % 97) / 97 - 0.5; // the same on every computer
  const L = 'ABCDEFGH', f3 = (x) => x.toFixed(3);
  // An ELISA as Gen5 writes it: a layout, a plate at 450 nm and the concentrations it calculated.
  function elisa() {
    const conc = [500, 250, 125, 62.5, 31.25, 15.63, 7.81];
    const id = (r, c) => (c < 2 ? (r < 7 ? `STD${r + 1}` : 'BLK') : `SPL${(c - 2 >> 1) * 8 + r + 1}`);
    const level = (r, c) => (c < 2 ? conc[r] ?? 0 : [310, 44, 128, 9, 205, 71, 18, 390, 52, 160, 27, 240, 96, 12, 330, 63, 145, 35, 280, 84, 21, 110, 190, 56, 400, 15, 73, 225, 40, 135, 260, 30, 99, 175, 60, 345, 24, 118, 210, 48][(c - 2 >> 1) * 8 + r]);
    const od = (r, c) => 0.052 + 3.1 * level(r, c) / (level(r, c) + 180) * (1 + noise(r * 12 + c) * 0.06);
    const back = (x) => 180 * (x - 0.052) / (3.1 - (x - 0.052));
    const lines = ['', 'Software Version\t3.11.19', '', '', 'Experiment File Path:\tC:\\Oefening\\ELISA voorbeeld.xpt', 'Protocol File Path:\tC:\\Oefening\\ELISA 450.prt', '', '', 'Plate Number\tPlate 1', 'Date\t14-9-2026', 'Time\t10:42:05', 'Reader Type:\tEpoch 2', 'Reader Serial Number:\t0000000', 'Reading Type\tReader', '',
      'Procedure Details', '', 'Plate Type\t96 WELL PLATE (Use plate lid)', 'Eject plate on completion', 'Read\tOD', '\tAbsorbance Endpoint', '\tFull Plate', '\tWavelengths:  450', '\tRead Speed: Normal,  Delay: 100 msec', '', 'Layout', `\t${Array.from({ length: 12 }, (_, c) => c + 1).join('\t')}`];
    const cols = [...Array(12).keys()];
    for (let r = 0; r < 8; r++) lines.push(`${L[r]}\t${cols.map((c) => id(r, c)).join('\t')}\tWell ID`, `\t${cols.map((c) => (c < 2 && r < 7 ? conc[r] : '')).join('\t')}\tConc/Dil`);
    lines.push('', 'Actual Temperature:\t23.4', '', 'Results', `\t${cols.map((c) => c + 1).join('\t')}`);
    for (let r = 0; r < 8; r++) lines.push(`${L[r]}\t${cols.map((c) => (r === 6 && c === 5 ? 'OVRFLW' : f3(od(r, c)))).join('\t')}\tOD:450`, `\t${cols.map((c) => (r === 6 && c === 5 ? '?????' : c < 2 && r === 7 ? '<0.000' : f3(back(od(r, c))))).join('\t')}\t[Concentration]`);
    return lines.join('\r\n') + '\r\n';
  }
  // Growth curves as Tecan i-control writes them in German or Dutch Windows: one row per well, the times next to each other, decimal commas.
  function growth() {
    const n = 25, times = Array.from({ length: n }, (_, i) => i * 1200), nl = (x, d) => x.toFixed(d).replace('.', ','), wide = (...a) => a.concat(Array(Math.max(0, n + 1 - a.length)).fill('')).join(';');
    const lines = [wide('Application: Tecan i-control', '', '', '', 'Tecan i-control , 2.0.10.0'), wide('Device: infinite 200Pro', '', '', '', 'Serial number: 0000000000'), wide(), wide('Date:', '15-9-2026'), wide('Time:', '09:15:31'), wide(), wide('Plate', '', '', '', 'Greiner 96 Flat Transparent'), wide(), wide('Label: OD600'), wide('Kinetic Cycles', '', '', '', n), wide('Interval Time', '', '', '', '00:20:00'), wide('Mode', '', '', '', 'Absorbance'), wide('Wavelength', '', '', '', 600, 'nm'), wide('Number of Flashes', '', '', '', 25), wide(), wide('Start Time:', '15-9-2026 09:16:02'), wide(),
      ['Cycle Nr.', ...times.map((_, i) => i + 1)].join(';'), ['Time [s]', ...times].join(';'), ['Temp. [°C]', ...times.map((_, i) => nl(37 + noise(i + 3) * 0.3, 1))].join(';')];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      const top = [1.12, 0.94, 0.61, 0][r] * (1 + noise(c * 5 + r) * 0.08), half = 11000 + r * 3200 + c * 150;
      lines.push([`${L[r]}${c + 1}`, ...times.map((s, i) => nl(0.085 + top / (1 + Math.exp((half - s) / 2300)) + noise(i * 13 + r * 6 + c) * 0.004, 4))].join(';'));
    }
    lines.push(wide(), wide('End Time:', '15-9-2026 17:16:40'));
    return lines.join('\r\n') + '\r\n';
  }
  return { files: [{ name: 'elisa-gen5.txt', text: elisa() }, { name: 'groeicurve-tecan.csv', text: growth() }] };
})();
