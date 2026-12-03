import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchPedidos,
  fetchGatos,
  updatePedidoStatus,
  aprovarPedido,
  reassignPedido,
} from "@/lib/backend";
import type { PedidoAdocao } from "@/lib/models";
import { useAuth } from "@/contexts/AuthContext";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

export default function PedidosAdocao() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [pedidoParaAprovar, setPedidoParaAprovar] = useState<PedidoAdocao | null>(
    null
  );
  const [mensagemComemorativa, setMensagemComemorativa] = useState("");

  // Novos estados para o fluxo de reassignment de status do gato
  const [reassignDialogOpen, setReassignDialogOpen] = useState(false);
  const [reassignPedidoState, setReassignPedidoState] = useState<{
    pedido: PedidoAdocao;
    novoPedidoStatus: string;
  } | null>(null);
  const [novoStatusGato, setNovoStatusGato] = useState<string>("no_campus");
  const [reassignLoading, setReassignLoading] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/auth");
    }
  }, [user, authLoading, navigate]);

  const { data: pedidos } = useQuery({
    queryKey: ["pedidos_adocao"],
    queryFn: fetchPedidos,
    enabled: !!user,
  });

  const updatePedidoStatusMutation = useMutation({
    mutationFn: async ({
      pedidoId,
      novoStatus,
    }: {
      pedidoId: string;
      novoStatus: string;
    }) => {
      await updatePedidoStatus(pedidoId, novoStatus);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pedidos_adocao"] });
      toast({ title: "Status do pedido atualizado com sucesso!" });
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao atualizar status do pedido",
        description: error?.response?.message || error?.message,
        variant: "destructive",
      });
    },
  });

  const approveAdoptionMutation = useMutation({
    mutationFn: async ({
      pedido,
      mensagem,
    }: {
      pedido: PedidoAdocao;
      mensagem: string;
    }) => {
      // 1. Atualizar status do gato e data de adoção; 2. aprovar o pedido.
      await aprovarPedido(pedido, mensagem);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pedidos_adocao"] });
      toast({ title: "Adoção aprovada e registrada com sucesso!" });
      setPedidoParaAprovar(null);
      setMensagemComemorativa("");
    },
    onError: (error: any) => {
      toast({
        title: "Erro ao aprovar adoção",
        description: error?.response?.message || error?.message,
        variant: "destructive",
      });
    },
  });

  const handleStatusChange = async (pedido: PedidoAdocao, novoStatus: string) => {
    // nada a fazer se não mudou
    if (novoStatus === pedido.status) return;

    // 1) Se o novo status do pedido é "Aprovado", preservamos o fluxo original:
    //    abrir o modal que coleta mensagem comemorativa e confirma a aprovação.
    if (novoStatus === "Aprovado") {
      setPedidoParaAprovar(pedido);
      return;
    }

    // 2) Se não é aprovação, e o pedido não tem gato associado, apenas atualize o pedido.
    if (!pedido.gatos || !pedido.gatos.id) {
      updatePedidoStatusMutation.mutate({ pedidoId: pedido.id, novoStatus });
      return;
    }

    try {
      // 3) Buscar status atual do gato para decidir se precisamos reassign
      const gatosList = await fetchGatos({});
      const gatoRow = gatosList.find((g) => g.id === pedido.gatos!.id);

      const gatoStatusAtual: string = gatoRow?.status ?? "";

      // 4) Se o gato já está 'adotado' e estamos mudando o pedido para algo diferente de "Aprovado"
      //    (já tratamos "Aprovado" acima), perguntamos ao usuário qual novo status aplicar ao gato.
      if (gatoStatusAtual === "adotado") {
        setReassignPedidoState({ pedido, novoPedidoStatus: novoStatus });
        setNovoStatusGato("no_campus"); // valor default no select do dialog
        setReassignDialogOpen(true);
        return;
      }

      // 5) Caso padrão: apenas atualize o pedido
      updatePedidoStatusMutation.mutate({ pedidoId: pedido.id, novoStatus });
    } catch (err: any) {
      toast({
        title: "Erro",
        description: err?.response?.message || err?.message || "Erro ao verificar status do gato",
        variant: "destructive",
      });
    }
  };

  // Confirmar o reassign: atualiza o gato e depois o pedido
  const handleConfirmReassign = async () => {
    if (!reassignPedidoState) return;
    const { pedido, novoPedidoStatus } = reassignPedidoState;

    if (!pedido.gatos?.id) {
      toast({ title: "Gato não encontrado" });
      setReassignDialogOpen(false);
      setReassignPedidoState(null);
      return;
    }

    setReassignLoading(true);

    try {
      // 1) atualizar o gato com o novo status escolhido pelo usuário;
      // 2) atualizar o pedido com o status desejado.
      await reassignPedido(pedido, novoPedidoStatus, novoStatusGato);

      // sucesso
      queryClient.invalidateQueries({ queryKey: ["pedidos_adocao"] });
      toast({ title: "Status do gato e do pedido atualizados com sucesso!" });
    } catch (err: any) {
      toast({
        title: "Erro ao atualizar",
        description: err?.response?.message || err?.message || "Erro ao atualizar gato/pedido",
        variant: "destructive",
      });
    } finally {
      setReassignLoading(false);
      setReassignDialogOpen(false);
      setReassignPedidoState(null);
    }
  };

  const handleCancelReassign = () => {
    setReassignDialogOpen(false);
    setReassignPedidoState(null);
  };

  const handleConfirmarAprovacao = () => {
    if (pedidoParaAprovar) {
      approveAdoptionMutation.mutate({
        pedido: pedidoParaAprovar,
        mensagem: mensagemComemorativa,
      });
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Aprovado":
        return "bg-green-100 text-green-800 border-green-300";
      case "Rejeitado":
        return "bg-red-100 text-red-800 border-red-300";
      default:
        return "bg-yellow-100 text-yellow-800 border-yellow-300";
    }
  };

  if (authLoading)
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Carregando...</p>
      </div>
    );
  if (!user) return null;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 py-8">
        <h1 className="text-4xl font-bold text-secondary mb-8">
          Pedidos de Adoção
        </h1>

        <div className="bg-card rounded-3xl border-4 border-accent p-6 shadow-card overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Gato</TableHead>
                <TableHead>Candidato</TableHead>
                <TableHead>Contato</TableHead>
                <TableHead className="text-center">Gerenciar Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pedidos?.map((pedido) => (
                <TableRow key={pedido.id}>
                  <TableCell>
                    {new Date(pedido.data_pedido).toLocaleDateString("pt-BR")}
                  </TableCell>
                  <TableCell>{pedido.gatos?.nome || "N/A"}</TableCell>
                  <TableCell>{pedido.nome_candidato}</TableCell>
                  <TableCell>{pedido.contato_candidato}</TableCell>
                  <TableCell className="text-center">
                    <Select
                      value={pedido.status}
                      onValueChange={(value) =>
                        handleStatusChange(pedido, value)
                      }
                    >
                      <SelectTrigger
                        className={`w-36 mx-auto ${getStatusColor(
                          pedido.status
                        )}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Pendente">Pendente</SelectItem>
                        <SelectItem value="Aprovado">Aprovado</SelectItem>
                        <SelectItem value="Rejeitado">Rejeitado</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {!pedidos ||
            (pedidos.length === 0 && (
              <p className="text-center text-muted-foreground py-8">
                Nenhum pedido de adoção encontrado.
              </p>
            ))}
        </div>
      </main>

      {/* Modal de Confirmação de Adoção */}
      <Dialog
        open={!!pedidoParaAprovar}
        onOpenChange={() => setPedidoParaAprovar(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Confirmar Adoção de {pedidoParaAprovar?.gatos?.nome}
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <p>
              Ao aprovar, o status do gato será alterado para "Adotado" e a data
              de hoje será registrada.
            </p>
            <Textarea
              placeholder="Escreva uma mensagem comemorativa (opcional)"
              value={mensagemComemorativa}
              onChange={(e) => setMensagemComemorativa(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPedidoParaAprovar(null)}>
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmarAprovacao}
              disabled={approveAdoptionMutation.isPending}
            >
              {approveAdoptionMutation.isPending
                ? "Salvando..."
                : "Confirmar Aprovação"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog para reassignment de status do gato quando ele já está adotado */}
      <Dialog open={reassignDialogOpen} onOpenChange={handleCancelReassign}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Gato já está marcado como "Adotado" — qual é o novo status?
            </DialogTitle>
          </DialogHeader>

          <div className="py-4 space-y-4">
            <p>
              O gato vinculado a este pedido está com status{" "}
              <strong>adotado</strong>. Você está alterando o status do pedido;
              por favor escolha qual status deveremos aplicar ao gato agora.
            </p>

            <div>
              <label className="block mb-2 font-medium">
                Novo status do gato
              </label>
              <Select
                value={novoStatusGato}
                onValueChange={(v) => setNovoStatusGato(v)}
              >
                <SelectTrigger className="rounded-xl w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no_campus">No Campus</SelectItem>
                  <SelectItem value="em_tratamento">Em Tratamento</SelectItem>
                  <SelectItem value="adotado">Adotado</SelectItem>
                  <SelectItem value="falecido">Falecido</SelectItem>
                  <SelectItem value="desconhecido">Desconhecido</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <p className="text-sm text-muted-foreground">
              Observação: se você escolher um status diferente de "adotado", a
              data de adoção/falecimento será removida do registro do gato.
            </p>
          </div>

          <DialogFooter>
            <Button
              variant="ghost"
              onClick={handleCancelReassign}
              disabled={reassignLoading}
            >
              Cancelar
            </Button>
            <Button onClick={handleConfirmReassign} disabled={reassignLoading}>
              {reassignLoading ? "Atualizando..." : "Confirmar e Atualizar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
