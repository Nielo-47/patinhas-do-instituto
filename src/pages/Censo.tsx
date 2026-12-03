import { useState, useEffect, useMemo } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CatCard } from "@/components/CatCard";
import { CatDetailsModal } from "@/components/CatDetailsModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchGatos } from "@/lib/backend";
import { Loader2, Search, Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { Cat, CatStatus } from "@/lib/models";

// MODIFICAÇÃO 1: Removido o status "adotado" das opções de filtro
const statusOptions: { value: CatStatus; label: string }[] = [
  { value: "no_campus", label: "No Campus" },
  { value: "em_tratamento", label: "Em Tratamento" },
  { value: "desconhecido", label: "Desconhecido" },
];

const PAGE_SIZE = 20;

const Censo = () => {
  const { data: gatos = [], isLoading } = useQuery({
    queryKey: ["gatos"],
    queryFn: fetchGatos,
  });
  const [selectedStatus, setSelectedStatus] = useState<CatStatus | "all">(
    "all"
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedCat, setSelectedCat] = useState<Cat | null>(null);
  const navigate = useNavigate();
  const { isProtetor } = useAuth();

  // Exclui falecidos e adotados (igual ao .neq antigo) — os três públicos
  // (Censo/Adotados/Memorial) compartilham o mesmo cache de ["gatos"].
  const cats = useMemo(
    () =>
      gatos.filter(
        (cat) => cat.status !== "falecido" && cat.status !== "adotado"
      ),
    [gatos]
  );

  const filteredCats = useMemo(() => {
    let filtered = cats;

    if (selectedStatus !== "all") {
      filtered = filtered.filter((cat) => cat.status === selectedStatus);
    }

    if (searchTerm) {
      filtered = filtered.filter((cat) =>
        cat.nome.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    return filtered;
  }, [cats, selectedStatus, searchTerm]);

  const visibleCats = filteredCats.slice(0, visibleCount);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedStatus, searchTerm]);

  return (
    <div className="min-h-screen gradient-purple-dark">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-6">
          <div className="flex gap-2 flex-wrap justify-center">
            <Button
              variant={selectedStatus === "all" ? "default" : "accent"}
              onClick={() => setSelectedStatus("all")}
            >
              Todos
            </Button>
            {statusOptions.map((option) => (
              <Button
                key={option.value}
                variant={selectedStatus === option.value ? "default" : "accent"}
                onClick={() => setSelectedStatus(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>

          <div className="flex gap-2 w-full md:w-auto">
            <div className="relative flex-1 md:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Pesquisar"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 rounded-full"
              />
            </div>
            {isProtetor && (
              <Button
                onClick={() => navigate("/cadastro-gato")}
                className="gap-2"
              >
                <Plus className="w-4 h-4" />
                Cadastrar
              </Button>
            )}
          </div>
        </div>

        <p className="text-center text-primary mb-6 text-lg font-bold">
          Mostrando {Math.min(visibleCount, filteredCats.length)} de{" "}
          {filteredCats.length} gatos
        </p>

        {/* Cats Grid/List */}
        {isLoading ? (
          <div className="flex justify-center items-center min-h-[400px]">
            <Loader2 className="w-12 h-12 animate-spin text-primary" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              {visibleCats.map((cat) => (
                <CatCard
                  key={cat.id}
                  id={cat.id}
                  nome={cat.nome}
                  foto={cat.fotos?.[0]}
                  castrado={cat.castrado}
                  vacinado={cat.vacinado}
                  onClick={() => setSelectedCat(cat)}
                />
              ))}
            </div>
            {filteredCats.length > visibleCats.length && (
              <div className="flex justify-center mt-8">
                <Button
                  variant="accent"
                  onClick={() => setVisibleCount((v) => v + PAGE_SIZE)}
                  className="gap-2"
                >
                  Ver mais ({filteredCats.length - visibleCats.length}{" "}
                  restantes)
                </Button>
              </div>
            )}
          </>
        )}
      </main>

      <CatDetailsModal
        cat={selectedCat}
        isOpen={!!selectedCat}
        onClose={() => setSelectedCat(null)}
      />

      <Footer />
    </div>
  );
};

export default Censo;
