import { Toaster as Sonner, toast } from "sonner";

const Toaster = ({ theme = "dark", style, ...props }) => {
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      style={{ zIndex: "var(--z-toast)", ...style }}
      toastOptions={{
        classNames: {
          toast:
            "group toast rounded-none group-[.toaster]:bg-[var(--vibs-black-2)] group-[.toaster]:text-[var(--vibs-ivory)] group-[.toaster]:border group-[.toaster]:border-[var(--vibs-gold)]/35 group-[.toaster]:shadow-xl font-sans text-sm",
          description: "group-[.toast]:text-[var(--vibs-muted)]",
          actionButton:
            "group-[.toast]:bg-[var(--vibs-gold)] group-[.toast]:text-[var(--vibs-black)] rounded-none",
          cancelButton:
            "group-[.toast]:bg-[var(--vibs-surface)] group-[.toast]:text-[var(--vibs-ivory)] rounded-none",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
