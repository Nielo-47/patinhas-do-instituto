import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { pb } from "@/lib/pb";
import type { AuthRecord } from "pocketbase";

interface AuthContextType {
  user: AuthRecord | null;
  loading: boolean;
  isProtetor: boolean;
  protetorId: string | null;
  isProtetorAdmin: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  isProtetor: false,
  protetorId: null,
  isProtetorAdmin: false,
});

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  // No PocketBase o registro de usuário É o perfil (users = protetores),
  // então protetorId/isProtetorAdmin vêm direto do authStore — sem a
  // consulta extra à tabela protetores que o Supabase exigia.
  const [user, setUser] = useState<AuthRecord | null>(pb.authStore.record);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const refresh = async () => {
      // Revalida o token/sessão salvo (o token dura 30 dias no servidor).
      if (pb.authStore.isValid) {
        try {
          await pb.collection("users").authRefresh();
        } catch {
          pb.authStore.clear();
        }
      }
      setUser(pb.authStore.record);
      setLoading(false);
    };

    const unsubscribe = pb.authStore.onChange(() => {
      setUser(pb.authStore.record);
    });

    refresh();
    return () => unsubscribe();
  }, []);

  const isProtetor = !!user;

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isProtetor,
        protetorId: user?.id ?? null,
        isProtetorAdmin: !!user?.is_admin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
