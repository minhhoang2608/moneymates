// Runner of `npm run perf:seed`: Jest already resolves the app's TypeScript, SQL migrations and aliases.
module.exports = {
  ...require("./jest.config"),
  testMatch: ["<rootDir>/perf/seed.perf.ts", "<rootDir>/perf/backup.perf.ts"],
};
