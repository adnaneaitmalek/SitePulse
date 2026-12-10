import type { CSSProperties } from "react";

function percentage(value: number, maximum: number) {
  return `${Math.min(100, value / maximum * 100)}%`;
}

export function ReportScale({ value, maximum, first, second, highIsGood = false }: {
  value: number;
  maximum: number;
  first: number;
  second: number;
  highIsGood?: boolean;
}) {
  const scale = {
    "--first-stop": percentage(first, maximum),
    "--second-stop": percentage(second, maximum),
    "--value-position": percentage(value, maximum),
  } as CSSProperties;
  return <div aria-hidden="true" className={highIsGood ? "report-scale report-scale--score" : "report-scale"} style={scale}><span /></div>;
}
