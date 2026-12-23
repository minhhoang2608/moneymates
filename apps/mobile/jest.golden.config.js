module.exports = {
  preset: "jest-expo",
  testEnvironment: "node",
  // mate-balance saves its case in a test database, which needs the Expo mocks and more time on a slow runner.
  testTimeout: 30000,
  setupFiles: ["<rootDir>/jest.setup.js"],
  testMatch: ["<rootDir>/golden/run.golden.test.ts"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
};
