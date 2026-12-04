import { describe, expect, it } from "vitest";
import {
  emailApprovalExt,
  isAllowedEmailApprovalFile,
} from "./iml-product-email-approval-upload";

describe("isAllowedEmailApprovalFile", () => {
  it("povolí .msg / .eml podle přípony", () => {
    expect(isAllowedEmailApprovalFile({ filename: "schvaleni.MSG" })).toBe(true);
    expect(isAllowedEmailApprovalFile({ filename: "a.eml" })).toBe(true);
    expect(isAllowedEmailApprovalFile({ filename: "x.pdf" })).toBe(false);
  });

  it("povolí outlook / rfc822 MIME", () => {
    expect(
      isAllowedEmailApprovalFile({
        filename: "mail",
        mimeType: "application/vnd.ms-outlook",
      })
    ).toBe(true);
    expect(
      isAllowedEmailApprovalFile({
        filename: "mail",
        mimeType: "message/rfc822",
      })
    ).toBe(true);
  });
});

describe("emailApprovalExt", () => {
  it("vrátí příponu z názvu nebo MIME", () => {
    expect(emailApprovalExt("x.msg")).toBe(".msg");
    expect(emailApprovalExt("x.eml")).toBe(".eml");
    expect(emailApprovalExt("x", "message/rfc822")).toBe(".eml");
  });
});
