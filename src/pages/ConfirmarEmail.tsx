import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { confirmEmail } from "@/lib/backend";
import { Card } from "@/components/ui/card";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";

// Confirmação de e-mail: o link do template aponta para
// /confirmar-email?token=... — aqui trocamos o token por verified=true.
const ConfirmarEmail = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [state, setState] = useState<"loading" | "ok" | "erro">(
    token ? "loading" : "erro"
  );

  useEffect(() => {
    if (!token) return;

    const run = async () => {
      const { error } = await confirmEmail(token);
      setState(error ? "erro" : "ok");
    };
    void run();
  }, [token]);

  return (
    <div className="min-h-screen flex items-center justify-center p-4 gradient-purple-dark">
      <Card className="w-full max-w-md p-8 bg-card border-4 border-accent rounded-3xl shadow-card">
        <div className="flex flex-col items-center mb-6">
          <Logo />
          {state === "loading" && (
            <>
              <Loader2 className="w-10 h-10 animate-spin text-accent mt-4" />
              <p className="text-center text-secondary mt-2">
                Confirmando seu e-mail...
              </p>
            </>
          )}
          {state === "ok" && (
            <>
              <CheckCircle2 className="w-10 h-10 text-green-600 mt-4" />
              <h1 className="text-2xl font-bold text-secondary mt-2">
                E-mail confirmado!
              </h1>
              <p className="text-center text-secondary mt-2">
                Sua conta está ativa. Faça login para continuar.
              </p>
              <Button onClick={() => navigate("/auth")} className="w-full mt-6">
                Ir para o login
              </Button>
            </>
          )}
          {state === "erro" && (
            <>
              <XCircle className="w-10 h-10 text-destructive mt-4" />
              <h1 className="text-2xl font-bold text-secondary mt-2">
                Link inválido
              </h1>
              <p className="text-center text-secondary mt-2">
                O link de confirmação é inválido ou já foi utilizado.
              </p>
              <Button onClick={() => navigate("/auth")} className="w-full mt-6">
                Voltar para o login
              </Button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
};

export default ConfirmarEmail;
