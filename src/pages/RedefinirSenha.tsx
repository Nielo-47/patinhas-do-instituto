import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { confirmPassword } from "@/lib/backend";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

export default function RedefinirSenha() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();

  // O PocketBase entrega o token de redefinição direto no link
  // (configurado no template do e-mail: /redefinir-senha?token=...).
  // Não há troca de código por sessão como no Supabase.
  const token = searchParams.get("token") ?? "";
  const hasToken = !!token;

  const [senha, setSenha] = useState("");
  const [confirmSenha, setConfirmSenha] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRedefinirSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasToken) {
      toast({
        title: "Link inválido",
        description: "O link de redefinição de senha é inválido ou expirou.",
        variant: "destructive",
      });
      return;
    }
    if (!senha || !confirmSenha) {
      toast({ title: "Preencha todos os campos", variant: "destructive" });
      return;
    }
    if (senha !== confirmSenha) {
      toast({ title: "As senhas não coincidem", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const { error } = await confirmPassword(token, senha);
      if (error) throw error;

      toast({ title: "Senha redefinida com sucesso!" });
      navigate("/auth");
    } catch (err: unknown) {
      const errorMessage =
        (err as { response?: { message?: string } })?.response?.message ||
        (err instanceof Error ? err.message : "") ||
        "Não foi possível redefinir a senha";

      toast({
        title: "Erro",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col p-4 gradient-purple-dark">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4">
        <div className="bg-primary rounded-3xl border-4 border-accent p-8 max-w-md w-full shadow-card animate-scale-in">
          <h1 className="text-3xl font-bold text-secondary mb-4 text-center">
            🔐 Redefinir Senha
          </h1>
          <p className="text-secondary/70 mb-6 text-center">
            Insira sua nova senha para concluir o processo de redefinição.
          </p>

          <form onSubmit={handleRedefinirSenha} className="space-y-6">
            <div>
              <Label htmlFor="senha">Nova Senha</Label>
              <PasswordInput
                id="senha"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                required
                className="rounded-xl"
              />
            </div>

            <div>
              <Label htmlFor="confirmSenha">Confirmar Senha</Label>
              <PasswordInput
                id="confirmSenha"
                value={confirmSenha}
                onChange={(e) => setConfirmSenha(e.target.value)}
                required
                className="rounded-xl"
              />
            </div>

            <Button
              type="submit"
              className="w-full flex justify-center gap-2"
              disabled={loading || !hasToken}
            >
              {!hasToken ? (
                "Link inválido"
              ) : loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Processando...
                </>
              ) : (
                "Redefinir Senha"
              )}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground mt-4">
            Lembrou sua senha?{" "}
            <button
              className="text-accent font-semibold hover:underline"
              onClick={() => navigate("/auth")}
            >
              Voltar para login
            </button>
          </p>
        </div>
      </main>

      <Footer />
    </div>
  );
}
