import React from 'react'
import { Check } from 'lucide-react'

export function ImportSteps({ labels, active, label }: { labels: readonly string[]; active: number; label: string }) {
  return <ol aria-label={label} className="giao-import-steps">{labels.map((text, index) =>
    <li key={text} data-step-state={index < active ? 'done' : index === active ? 'active' : 'future'} aria-current={index === active ? 'step' : undefined}>
      <span className="giao-import-step-dot" aria-hidden="true">{index < active ? <Check className="w-3 h-3" /> : index + 1}</span><span>{text}</span>
    </li>)}</ol>
}
