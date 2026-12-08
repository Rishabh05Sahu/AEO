import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

interface GettingStartedProps {
  basePath: string;
  competitorCount: number;
  activePromptCount: number;
  engineCount: number;
}

/** Setup checklist shown until the first answers exist. Every step reflects real state. */
export function GettingStarted({ basePath, competitorCount, activePromptCount, engineCount }: GettingStartedProps) {
  const steps = [
    { done: competitorCount > 0, label: "Add competitors", href: `${basePath}/competitors` },
    { done: activePromptCount > 0, label: "Add prompts your buyers ask", href: `${basePath}/prompts` },
    { done: engineCount > 0, label: "Connect an answer engine (configured by your administrator)", href: null },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Set up AI visibility monitoring</CardTitle>
        <CardDescription>Complete these steps, then run monitoring to collect your first answers.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2">
          {steps.map((step) => (
            <li key={step.label} className="flex items-center gap-2 text-sm">
              {step.done ? (
                <CheckCircle2Icon className="size-4 text-success" aria-label="Done" />
              ) : (
                <CircleIcon className="size-4 text-muted-foreground" aria-label="To do" />
              )}
              {step.href && !step.done ? (
                <Link href={step.href as Route} className="text-primary hover:underline">
                  {step.label}
                </Link>
              ) : (
                <span className={step.done ? "text-muted-foreground" : undefined}>{step.label}</span>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
