"use client"

import * as React from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"

import { cn } from "@/lib/utils"
// [t93] o painel se fecha sozinho (o pedido do dono): um popover que espera
// o clique infinite mente sobre a própria higiene de uso.
import { useIdleAutoDismiss, AUTO_FECHO_PADRAO_MS } from "@/hooks/useIdleAutoDismiss"

function Popover({
  open,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  // [t93] controlado por dentro: o auto-fecho precisa poder fechar o painel
  // mesmo quando o consumidor não passa `open`.
  const [interno, setInterno] = React.useState(false)
  const controlado = open !== undefined
  const aberto = controlado ? !!open : interno
  const setAberto = React.useCallback(
    (v: boolean) => {
      if (!controlado) setInterno(v)
      onOpenChange?.(v)
    },
    [controlado, onOpenChange],
  )
  useIdleAutoDismiss(aberto, () => setAberto(false), AUTO_FECHO_PADRAO_MS)
  return <PopoverPrimitive.Root data-slot="popover" open={aberto} onOpenChange={setAberto} {...props} />
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

function PopoverContent({
  className,
  align = "center",
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 w-72 origin-(--radix-popover-content-transform-origin) rounded-md border p-4 shadow-md outline-hidden",
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

function PopoverAnchor({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />
}

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor }
