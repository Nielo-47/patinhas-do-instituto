import { useState, useEffect } from "react";
import { Cat as CatIcon } from "lucide-react";

interface CatImgProps {
  src: string;
  alt: string;
  className?: string;
}

/**
 * Imagem com placeholder de carregamento/erro (mesmo padrão visual do
 * CatCard): mostra o ícone do gatinho enquanto carrega ou se falhar, com
 * fade-in ao completar. Use para todas as fotos de gatos fora do CatCard.
 */
export const CatImg = ({ src, alt, className }: CatImgProps) => {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);

  // Reset dos estados quando a foto muda (ex.: edição)
  useEffect(() => {
    setLoaded(false);
    setError(false);
  }, [src]);

  if (!src || error) {
    return (
      <div
        className={`flex items-center justify-center bg-muted ${className ?? ""}`}
      >
        <CatIcon className="w-12 h-12 text-secondary animate-pulse" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={`${className ?? ""} transition-opacity duration-300 ${
        loaded ? "opacity-100" : "opacity-0"
      }`}
      onLoad={() => setLoaded(true)}
      onError={() => setError(true)}
    />
  );
};
