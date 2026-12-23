import { tx, useLang } from "@/i18n/tx";
import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  useLang();
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      containerAriaLabel={tx("Notifications")}
      className="toaster group"
      toastOptions={{
        classNames: {
          // select-none: a toast is a notice, not a document. Dragging over
          // one mid-call used to leave a blue selection on the screen.
          toast:
            "group toast select-none group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "select-none group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-fill group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
