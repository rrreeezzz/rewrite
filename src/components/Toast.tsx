import { CheckCircle2 } from "lucide-react";

interface ToastProps {
  show: boolean;
  message: string;
}

export function Toast({ show, message }: ToastProps) {
  if (!show) return null;

  return (
    <div className="fixed bottom-6 right-6 bg-green-500 text-white px-5 py-3 rounded-lg shadow-xl flex items-center gap-2 animate-fadeInOut">
      <CheckCircle2 className="w-5 h-5" />
      {message}
    </div>
  );
}
