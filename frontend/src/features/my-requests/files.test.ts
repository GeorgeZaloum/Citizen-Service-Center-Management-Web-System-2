import { acceptOf, fileProblem } from "./files";

const file = (name: string, type: string, size = 100) => new File([new Uint8Array(size)], name, { type });

describe("fileProblem (FR-REQ-02 before the upload)", () => {
  it("accepts the allowed kinds by name and browser type", () => {
    expect(fileProblem(file("lease.pdf", "application/pdf"), ["PDF"], 2)).toBeNull();
    expect(fileProblem(file("photo.JPEG", "image/jpeg"), ["JPG", "PNG"], 2)).toBeNull();
    // Some browsers send no type: the name decides, and the server reads the content.
    expect(fileProblem(file("plan.png", ""), ["PNG"], 2)).toBeNull();
  });

  it("refuses another kind, a renamed file, an empty file and a file over the limit", () => {
    expect(fileProblem(file("notes.txt", "text/plain"), ["PDF"], 2)).toBe("wrongType");
    expect(fileProblem(file("fake.pdf", "image/png"), ["PDF"], 2)).toBe("wrongType");
    expect(fileProblem(file("empty.pdf", "application/pdf", 0), ["PDF"], 2)).toBe("empty");
    expect(fileProblem(file("big.pdf", "application/pdf", 2 * 1024 * 1024 + 1), ["PDF"], 2)).toBe("tooLarge");
  });

  it("builds the file input's accept list", () => {
    expect(acceptOf(["PDF", "JPG"])).toBe("application/pdf,.pdf,image/jpeg,.jpg,.jpeg");
  });
});
