"use client";

import { useEffect, useState } from "react";
import { Toaster } from "react-hot-toast";

// On phones the bottom nav owns the bottom edge, so toasts move to the top.
export function AppToaster() {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return <Toaster position={isMobile ? "top-center" : "bottom-right"} />;
}
