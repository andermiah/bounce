import { describe, expect, it } from "vitest";
import { readHeaders } from "../src/mail";

const bytes = (text: string) => new TextEncoder().encode(text);
const bodyOf = (text: string) => new TextDecoder().decode(bytes(text).subarray(readHeaders(bytes(text)).bodyStart));

describe("readHeaders", () => {
  it("finds the body after CRLF line endings", () => {
    expect(bodyOf("Subject: Hi\r\nFrom: a@example.com\r\n\r\nBody\r\n")).toBe("Body\r\n");
  });

  it("finds the body after bare LF line endings", () => {
    const raw = "Subject: Hi\nFrom: a@example.com\n\nBody\n";
    expect(bodyOf(raw)).toBe("Body\n");
    expect(readHeaders(bytes(raw)).fields.get("subject")).toEqual(["Hi"]);
  });

  it("keeps every value of a repeated field in order", () => {
    const { fields } = readHeaders(bytes("Received: one\r\nReceived: two\r\n\r\n"));
    expect(fields.get("received")).toEqual(["one", "two"]);
  });
});
