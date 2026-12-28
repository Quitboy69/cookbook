// Muss als ALLERERSTES geladen werden (vor config.js und db.js):
// schaltet den Desktop-Modus ein und blendet technische Hinweise aus.
process.env.COCKPIT_DESKTOP = '1';
process.title = 'Agentur-Cockpit';

const emitWarning = process.emitWarning;
process.emitWarning = function (warning, ...args) {
  const type = typeof args[0] === 'string' ? args[0] : args[0]?.type;
  // node:sqlite meldet sich als "experimentell" – fuer Anwender nur verwirrend.
  if (type === 'ExperimentalWarning' || warning?.name === 'ExperimentalWarning') return;
  return emitWarning.call(this, warning, ...args);
};
