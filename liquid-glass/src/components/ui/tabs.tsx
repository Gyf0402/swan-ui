import { Tabs as TabsPrimitive } from 'radix-ui'
import * as React from 'react'

import { cn } from '@/lib/utils'
import { GlassLens } from '@/components/liquid-glass/glass-lens'

// Retain Radix's tab/panel relationships and keyboard focus. The same
// travelling lens as GlassTabs handles the pointer and the selected pill.
const Selection = React.createContext<string | null>(null)

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn('flex flex-col', className)} {...props} />
}

function TabsList({ current, children, className, ...props }: React.ComponentProps<typeof TabsPrimitive.List> & { current: string }) {
  return (
    <TabsPrimitive.List data-slot="tabs-list" data-glass-host="" data-glass-tempo="quick"
      className={cn('relative isolate inline-flex shrink-0 items-center gap-0.5 rounded-full bg-black/[0.05] p-0.5 dark:bg-white/[0.08]', className)} {...props}>
      <GlassLens value={current} orientation="horizontal" />
      <Selection.Provider value={current}>{children}</Selection.Provider>
    </TabsPrimitive.List>
  )
}

function TabsTrigger({ className, children, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const current = React.useContext(Selection)
  return (
    <TabsPrimitive.Trigger data-slot="tabs-trigger"
      className={cn(
        'relative inline-flex h-7 cursor-pointer items-center justify-center rounded-full px-2.5 text-ui whitespace-nowrap text-muted-foreground transition-colors duration-150 hover:text-foreground disabled:pointer-events-none disabled:opacity-50 data-[state=active]:font-medium data-[state=active]:text-foreground [[data-glass-moving]_&]:transition-none',
        className,
      )} {...props}>
      {current === props.value && <span aria-hidden data-glass-highlight="" className="absolute inset-0 rounded-full bg-surface shadow-sm [[data-glass-moving]_&]:opacity-0" />}
      <span className="relative z-20 inline-flex items-center gap-1.5">{children}</span>
    </TabsPrimitive.Trigger>
  )
}

/** Radix makes a panel focusable; its ring sits inside, so a clipping frame never hides it. */
function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn('focus-visible:outline-offset-[-2px]', className)} {...props} />
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
