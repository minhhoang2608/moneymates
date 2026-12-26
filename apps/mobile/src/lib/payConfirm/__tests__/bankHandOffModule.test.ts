describe("bank-hand-off isPackageInstalled", () => {
  it("rejects with unsupported when the native module is not available", async () => {
    const { isPackageInstalled } = jest.requireActual("../../../../modules/bank-hand-off");
    await expect(isPackageInstalled("vn.com.techcombank.bb.app")).rejects.toThrow("unsupported");
  });
});
