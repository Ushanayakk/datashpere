// Evaluate arithmetic-only formulas with a parser instead of executing JavaScript.
function evaluateArithmetic(expression) {
  const tokens = expression.match(/\d*\.?\d+(?:e[+-]?\d+)?|[()+\-*/]/gi) || [];
  if (tokens.join("") !== expression.replace(/\s+/g, "")) {
    throw new Error("Calculated-column formula contains unsupported characters.");
  }
  let position = 0;

  // Parse literals, unary signs, and parenthesized expressions.
  const parsePrimary = () => {
    if (tokens[position] === "+" || tokens[position] === "-") {
      const sign = tokens[position++] === "-" ? -1 : 1;
      return sign * parsePrimary();
    }
    if (tokens[position] === "(") {
      position++;
      const value = parseSum();
      if (tokens[position++] !== ")") throw new Error("Calculated-column formula has unbalanced parentheses.");
      return value;
    }
    const token = tokens[position++];
    const value = Number(token);
    if (!token || !Number.isFinite(value)) throw new Error("Calculated-column formula is invalid.");
    return value;
  };

  // Parse multiplication/division before addition/subtraction.
  const parseProduct = () => {
    let value = parsePrimary();
    while (tokens[position] === "*" || tokens[position] === "/") {
      const operator = tokens[position++];
      const next = parsePrimary();
      value = operator === "*" ? value * next : value / next;
    }
    return value;
  };

  // Parse the lowest-precedence arithmetic operations.
  const parseSum = () => {
    let value = parseProduct();
    while (tokens[position] === "+" || tokens[position] === "-") {
      const operator = tokens[position++];
      const next = parseProduct();
      value = operator === "+" ? value + next : value - next;
    }
    return value;
  };

  const result = parseSum();
  if (position !== tokens.length) throw new Error("Calculated-column formula is invalid.");
  return result;
}

module.exports = evaluateArithmetic;
