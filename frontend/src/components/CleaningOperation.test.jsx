import { fireEvent, render, screen } from "@testing-library/react";
import CleaningOperation from "./CleaningOperation";

const numericMeta = {
  columnStats: {
    value: { type: "number" },
  },
};

const iqrRows = [1, 2, 3, 4, 100].map((value) => ({ value }));

describe("outlier cleaning controls", () => {
  test("previews IQR outlier rows and sends the selected configuration", () => {
    const onApply = jest.fn();
    render(
      <CleaningOperation
        title="Remove outlier rows"
        type="outliers"
        columns={["value"]}
        rows={iqrRows}
        meta={numericMeta}
        onApply={onApply}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Configure/ }));
    fireEvent.click(screen.getByRole("checkbox"));

    expect(screen.getByText(/Rows matching this rule:/).textContent).toContain("1");
    fireEvent.click(screen.getByRole("button", { name: "Remove 1 outlier row" }));

    expect(onApply).toHaveBeenCalledWith(
      ["value"],
      { method: "iqr", threshold: 1.5 },
      expect.any(Function)
    );
  });

  test("allows selecting z-score and adjusting its cutoff", () => {
    const onApply = jest.fn();
    render(
      <CleaningOperation
        title="Remove outlier rows"
        type="outliers"
        columns={["value"]}
        rows={[0, 0, 0, 0, 10].map((value) => ({ value }))}
        meta={numericMeta}
        onApply={onApply}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Configure/ }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("Detection method"), {
      target: { value: "zscore" },
    });

    const applyButton = screen.getByRole("button", { name: "Remove 0 outlier rows" });
    expect(applyButton.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Z-score cutoff"), {
      target: { value: "1.5" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Remove 1 outlier row" }));
    expect(onApply).toHaveBeenCalledWith(
      ["value"],
      { method: "zscore", threshold: 1.5 },
      expect.any(Function)
    );
  });
});
