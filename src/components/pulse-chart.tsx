import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { LadderStep } from "@/lib/ammora/types";

export function PulseChart({ steps }: { steps: LadderStep[] }) {
  if (steps.length < 2) {
    return (
      <p className="text-sm text-muted">
        Not enough executable sizes came back from the SDK to draw a depth curve.
      </p>
    );
  }
  const data = steps.map((step) => ({
    size: step.amountIn,
    impact: step.impactBps === null ? 0 : step.impactBps / 100,
  }));
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
          <XAxis dataKey="size" stroke="var(--color-muted)" tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
          <YAxis
            stroke="var(--color-muted)"
            tick={{ fill: "var(--color-muted)", fontSize: 11 }}
            unit="%"
            width={42}
          />
          <Tooltip
            contentStyle={{
              background: "var(--color-navy)",
              border: "1px solid var(--color-line)",
              borderRadius: 12,
              color: "var(--color-fg)",
            }}
            formatter={(value) => [`${Number(value).toFixed(2)}%`, "Impact vs smallest"]}
          />
          <Line
            type="monotone"
            dataKey="impact"
            stroke="var(--color-aqua)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "var(--color-electric)", stroke: "var(--color-aqua)" }}
            isAnimationActive
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
