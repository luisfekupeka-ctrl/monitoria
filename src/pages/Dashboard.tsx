import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  Laptop, 
  Handshake, 
  AlertTriangle, 
  ArrowRightLeft,
  Plus,
  TrendingUp,
  TrendingDown,
  ChevronRight,
  Calendar,
  Clock,
  CheckCircle2
} from 'lucide-react';
import { motion } from 'motion/react';
import { Loan } from '../types';
import { cn, formatDate, formatTime, getLocalDateString } from '../lib/utils';
import { supabase, fetchAllRows } from '../lib/supabase';
import { QRCodeSVG } from 'qrcode.react';
import { Bell, Copy, Check as CheckIcon, ShoppingBag, QrCode } from 'lucide-react';
import { fetchPurchaseRequests } from '../lib/purchasesService';

export function Dashboard() {
  const [lowStockCount, setLowStockCount] = useState(0);
  const [availableNotebooks, setAvailableNotebooks] = useState(0);
  const [loanedNotebooks, setLoanedNotebooks] = useState(0);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [todayRequests, setTodayRequests] = useState<any[]>([]);
  const [pendingPurchasesCount, setPendingPurchasesCount] = useState<number>(0);
  const [activeToken, setActiveToken] = useState('initial-portal-access');
  const [isRotating, setIsRotating] = useState(false);

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const fetchData = async () => {
      try {
        const todayStr = getLocalDateString();
        const [pRes, lRes, nRes, trRes, settingsRes] = await Promise.all([
          fetchAllRows<{ quantity: number; min_quantity: number }>('products', 'quantity, min_quantity', { orderBy: 'id' }),
          supabase.from('loans').select('id, beneficiary_id, beneficiary_name, loan_date, operator_id, operator_name, status, loan_items(notebook_code)').eq('status', 'active').order('loan_date', { ascending: false }),
          fetchAllRows<{ status: string }>('notebooks', 'status', { orderBy: 'id' }),
          supabase.from('teacher_requests').select('id, professor_id, requested_items, start_time, return_deadline, destination, observations, status, professor:professors(name)').eq('scheduled_date', todayStr).order('start_time', { ascending: true }),
          supabase.from('system_settings').select('value').eq('key', 'active_request_token').maybeSingle()
        ]);

        if (pRes.data) {
          setLowStockCount(pRes.data.filter(p => (p.quantity ?? 0) <= (p.min_quantity ?? 0)).length);
        }

        if (settingsRes.data?.value?.token) {
          setActiveToken(settingsRes.data.value.token);
        }

        if (lRes.data) {
          setLoans((lRes.data || []).map(l => ({
            ...l,
            beneficiaryId: l.beneficiary_id,
            beneficiaryName: l.beneficiary_name || 'N/A',
            loanDate: l.loan_date,
            operatorId: l.operator_id || l.beneficiary_id,
            operatorName: l.operator_name || 'Monitor',
            items: Array.isArray(l.loan_items) ? l.loan_items.map((item: any) => item.notebook_code) : []
          })));
        }

        if (nRes.data) {
          setAvailableNotebooks(nRes.data.filter(n => n.status === 'available').length);
          setLoanedNotebooks(nRes.data.filter(n => n.status === 'loaned').length);
        }

        let rawTrData = trRes.data;
        if (!rawTrData && trRes.error) {
          const [fallback, profsRes] = await Promise.all([
            supabase.from('teacher_requests').select('id, professor_id, requested_items, start_time, return_deadline, destination, observations, status').eq('scheduled_date', todayStr).order('start_time', { ascending: true }),
            supabase.from('professors').select('id, name')
          ]);
          const profMap = Object.fromEntries((profsRes.data || []).map((p: any) => [p.id, p.name]));
          rawTrData = (fallback.data || []).map((r: any) => ({
            ...r,
            professor: { name: profMap[r.professor_id] || 'Professor' }
          }));
        }

        if (rawTrData) {
          setTodayRequests(rawTrData.map((r: any) => ({
            ...r,
            professor: r.professor?.name ? r.professor : { name: 'Professor' }
          })));
        }

        const purchasesData = await fetchPurchaseRequests();
        setPendingPurchasesCount(purchasesData.filter(p => p.status === 'pending').length);
      } catch (err) {
        console.error("Error fetching dashboard data:", err);
      }
    };

    const debouncedFetch = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(fetchData, 500);
    };

    fetchData();

    // Fallback polling every 2 minutes (Realtime handles immediate updates)
    const pollInterval = setInterval(fetchData, 120000);

    // Supabase Realtime channel for instant reactive updates
    const channel = supabase
      .channel('dashboard-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teacher_requests' }, debouncedFetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchase_requests' }, debouncedFetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'loans' }, debouncedFetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notebooks' }, debouncedFetch)
      .subscribe();

    return () => {
      clearInterval(pollInterval);
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, []);

  const lowStockProducts = lowStockCount;
  const recentMovements = 28; // Mocked for now

  const stats = [
    { 
      label: 'Reservas para Hoje', 
      value: todayRequests.length, 
      icon: Calendar, 
      color: 'bg-amber-500/10 text-amber-600',
      trend: `${todayRequests.length} ped.`,
      trendUp: todayRequests.length > 0
    },
    { 
      label: 'Equipamentos Disponíveis', 
      value: availableNotebooks, 
      icon: Laptop, 
      color: 'bg-sesi-blue/10 text-sesi-blue',
      trend: '+2%',
      trendUp: true
    },
    { 
      label: 'Equipamentos Emprestados', 
      value: loanedNotebooks, 
      icon: Handshake, 
      color: 'bg-sesi-yellow/10 text-sesi-yellow',
      trend: '-1%',
      trendUp: false
    },
    { 
      label: 'Estoque Baixo', 
      value: lowStockProducts, 
      icon: AlertTriangle, 
      color: 'bg-orange-100 text-orange-600',
      trend: '+12%',
      trendUp: true
    },
  ];

  const handleRotateToken = async () => {
    if (!confirm('Deseja gerar um novo QR Code? O anterior deixará de funcionar imediatamente.')) return;
    
    setIsRotating(true);
    try {
      const newToken = Math.random().toString(36).substring(2, 10) + '-' + Math.random().toString(36).substring(2, 10);
      
      const { error } = await supabase
        .from('system_settings')
        .update({ value: { token: newToken }, updated_at: new Date().toISOString() })
        .eq('key', 'active_request_token');

      if (error) throw error;
      
      setActiveToken(newToken);
      alert('✅ Novo QR Code gerado com sucesso!');
    } catch (err: any) {
      console.error('Rotation Error:', err);
      const msg = err.message || JSON.stringify(err);
      alert('❌ Erro ao gerar novo token: ' + msg);
    } finally {
      setIsRotating(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8"
    >
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Dashboard Overview</h2>
          <p className="text-slate-500 text-sm mt-1">Bem-vindo de volta! Aqui está o resumo do inventário hoje.</p>
        </div>
        <Link 
          to="/emprestimos"
          className="flex items-center gap-2 bg-sesi-yellow px-5 py-2.5 rounded-xl font-bold text-sm hover:bg-amber-400 transition-all shadow-lg shadow-sesi-yellow/20 text-slate-900"
        >
          <Plus size={18} />
          Novo Registro
        </Link>
      </div>

      {/* Overdue Notification Banner */}
      {(() => {
        const now = new Date();
        const isAfterCutoff = now.getHours() > 17 || (now.getHours() === 17 && now.getMinutes() >= 45);
        const activeLoans = (loans || []).filter(l => l.status === 'active');
        
        if (isAfterCutoff && activeLoans.length > 0) {
          const uniqueNames = [...new Set(activeLoans.map(l => l.beneficiaryName).filter(Boolean))];
          const totalItems = activeLoans.reduce((acc, l) => acc + (l.items?.length || 0), 0);
          
          return (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-red-50 border-2 border-red-200 rounded-2xl p-5 flex items-center gap-4"
            >
              <div className="size-12 bg-red-100 rounded-xl flex items-center justify-center shrink-0">
                <AlertTriangle size={24} className="text-red-600 animate-pulse" />
              </div>
              <div className="flex-1">
                <h3 className="text-red-800 font-black text-sm">⏰ ATENÇÃO: {totalItems} equipamento(s) em atraso!</h3>
                <p className="text-red-600 text-xs mt-1">
                  Horário de devolução (17:45) passou. Pendente com: <strong>{uniqueNames.join(', ')}</strong>
                </p>
              </div>
              <Link
                to="/usuarios"
                className="px-4 py-2 bg-red-600 text-white rounded-xl text-xs font-black hover:bg-red-700 transition-all shrink-0"
              >
                VER USUÁRIOS →
              </Link>
            </motion.div>
          );
        }
        return null;
      })()}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat, i) => (
          <motion.div 
            key={i}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.1 }}
            className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-all group"
          >
            <div className="flex justify-between items-start mb-4">
              <div className={cn("p-3 rounded-xl transition-colors", stat.color)}>
                <stat.icon size={24} />
              </div>
              <span className={cn(
                "text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1",
                stat.trendUp ? "text-emerald-600 bg-emerald-50" : "text-rose-600 bg-rose-50"
              )}>
                {stat.trendUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                {stat.trend}
              </span>
            </div>
            <p className="text-slate-500 text-sm font-medium">{stat.label}</p>
            <p className="text-3xl font-bold text-slate-900 mt-1">{stat.value.toString().padStart(2, '0')}</p>
          </motion.div>
        ))}
      </div>

      {/* Today's Teacher Reservations Table */}
      <div className="bg-white rounded-[2.5rem] border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-8 py-6 border-b border-slate-100 flex items-center justify-between bg-amber-50/30">
          <div className="flex items-center gap-3">
            <div className="size-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center">
              <Calendar size={20} />
            </div>
            <div>
              <h3 className="text-xl font-black text-slate-900">Reservas de Professores para Hoje ({todayRequests.length})</h3>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {formatDate(getLocalDateString())} • Solicitações feitas pelos professores no portal
              </p>
            </div>
          </div>
          <Link 
            to="/emprestimos"
            className="bg-amber-500 text-white px-5 py-2.5 rounded-xl text-xs font-black hover:bg-amber-600 transition-all shadow-md shadow-amber-500/20 flex items-center gap-2"
          >
            <span>GERENCIAR NA MONITORIA</span>
            <ChevronRight size={16} />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Professor</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Equipamentos Pedidos</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Horário</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Destino</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Status</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {todayRequests.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-8 py-5">
                    <div className="flex items-center gap-4">
                      <div className="size-10 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-600 font-black text-xs">
                        {((req.professor?.name || 'P').trim().split(' ').filter(Boolean).map((n: string) => n[0]).join('') || 'P').slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex flex-col">
                        <span className="text-sm font-black text-slate-900">{req.professor?.name || 'Professor'}</span>
                        {req.observations && (
                          <span className="text-[10px] font-medium text-slate-400 italic">"{req.observations}"</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-8 py-5">
                    <div className="flex flex-wrap gap-1.5">
                      {(() => {
                        const items = typeof req.requested_items === 'string' 
                          ? (() => { try { return JSON.parse(req.requested_items); } catch { return {}; } })()
                          : (req.requested_items || {});
                        return Object.keys(items || {}).filter(k => items[k] > 0).map(type => (
                          <span key={type} className="px-2.5 py-1 bg-blue-50 text-sesi-blue rounded-lg text-[10px] font-black border border-blue-100 uppercase">
                            {items[type]}x {type}
                          </span>
                        ));
                      })()}
                    </div>
                  </td>
                  <td className="px-8 py-5">
                    <div className="flex items-center gap-1.5">
                      <Clock size={14} className="text-amber-500" />
                      <span className="text-sm font-black text-slate-700">{req.start_time}</span>
                      {req.return_deadline && (
                        <span className="text-[10px] font-bold text-slate-400">até {req.return_deadline}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-8 py-5">
                    <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {req.destination || 'Geral'}
                    </span>
                  </td>
                  <td className="px-8 py-5">
                    <span className={cn(
                      "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase",
                      req.status === 'pending' && "bg-amber-50 text-amber-600 border border-amber-200",
                      req.status === 'approved' && "bg-emerald-50 text-emerald-600 border border-emerald-200",
                      req.status === 'prepared' && "bg-blue-50 text-blue-600 border border-blue-200",
                      req.status === 'rejected' && "bg-rose-50 text-rose-600 border border-rose-200"
                    )}>
                      {req.status === 'pending' && 'Pendente'}
                      {req.status === 'approved' && 'Aprovada'}
                      {req.status === 'prepared' && 'Preparada'}
                      {req.status === 'rejected' && 'Rejeitada'}
                    </span>
                  </td>
                  <td className="px-8 py-5 text-right">
                    <Link
                      to="/emprestimos"
                      className="inline-flex items-center gap-1 text-xs font-black text-sesi-blue hover:underline"
                    >
                      Separar →
                    </Link>
                  </td>
                </tr>
              ))}
              {todayRequests.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-8 py-12 text-center text-slate-400 text-sm font-medium italic">
                    <div className="flex flex-col items-center gap-2">
                      <Calendar size={28} className="opacity-20" />
                      Nenhuma reserva solicitada por professores para hoje.
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Loans Table */}
      <div className="bg-white rounded-[2.5rem] border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-8 py-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/30">
          <div>
            <h3 className="text-xl font-black text-slate-900">Empréstimos Ativos</h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5">Acompanhamento em tempo real das saídas.</p>
          </div>
          <Link to="/emprestimos" className="bg-sesi-blue/10 text-sesi-blue px-4 py-2 rounded-xl text-xs font-black hover:bg-sesi-blue/20 transition-all">
            Ver todos
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Beneficiário</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Equipamentos</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Horário</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Status</th>
                <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loans.filter(l => l.status === 'active').slice(0, 5).map((loan) => (
                <tr key={loan.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-8 py-5">
                    <div className="flex items-center gap-4">
                      <div className="size-10 rounded-2xl bg-sesi-blue/10 flex items-center justify-center text-sesi-blue font-black text-xs">
                        {((loan.beneficiaryName || 'U').trim().split(' ').filter(Boolean).map(n => n[0]).join('') || 'U').slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex flex-col">
                        <span className="text-sm font-black text-slate-900">{loan.beneficiaryName || 'N/A'}</span>
                        <span className="text-[10px] font-bold text-slate-400 uppercase">{loan.operatorName || 'Sistema'}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-8 py-5">
                    <div className="flex flex-wrap gap-1.5">
                      {(loan.items || []).slice(0, 3).map(item => (
                        <span key={item} className="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-black font-mono border border-slate-200">
                          {item}
                        </span>
                      ))}
                      {(loan.items || []).length > 3 && (
                        <span className="px-2 py-1 bg-sesi-yellow/20 text-sesi-yellow rounded-lg text-[10px] font-black border border-sesi-yellow/30">
                          +{(loan.items || []).length - 3}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-8 py-5">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-slate-600">{formatTime(loan.loanDate)}</span>
                      <span className="text-[10px] font-bold text-slate-400">{formatDate(loan.loanDate)}</span>
                    </div>
                  </td>
                  <td className="px-8 py-5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-600 border border-emerald-100">
                      <div className="size-1.5 bg-emerald-500 rounded-full animate-pulse" />
                      EM USO
                    </span>
                  </td>
                  <td className="px-8 py-5 text-right">
                    <button className="size-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-sesi-blue transition-all">
                      <ChevronRight size={18} />
                    </button>
                  </td>
                </tr>
              ))}
              {loans.filter(l => l.status === 'active').length === 0 && (
                <tr>
                  <td colSpan={5} className="px-8 py-16 text-center text-slate-400 text-sm font-medium italic">
                    <div className="flex flex-col items-center gap-2">
                      <Laptop size={32} className="opacity-20" />
                      Nenhum notebook em uso no momento.
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* QR Code and Quick Actions Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mt-12">
        {/* QR Code Card - Professor Portal */}
        <motion.div 
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="bg-white rounded-[3rem] border border-slate-200 shadow-xl p-8 flex flex-col items-center text-center group"
        >
          <div className="size-14 bg-sesi-blue/10 text-sesi-blue rounded-3xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
            <Bell size={28} />
          </div>
          <h3 className="text-lg font-black text-slate-900 tracking-tight mb-1">Portal do Professor</h3>
          <p className="text-xs text-slate-500 font-medium mb-6">
            Aponte a câmera para reservas de notebooks.
          </p>
          
          <div className="p-4 bg-slate-50 rounded-[2rem] border-2 border-slate-100 flex items-center justify-center mb-6 shadow-inner">
            <QRCodeSVG 
              value={`${window.location.origin}/r/${activeToken}`} 
              size={150}
              level="H"
              includeMargin={false}
              className="rounded-xl"
            />
          </div>

          <div className="w-full space-y-2.5">
             <button 
               onClick={() => {
                 navigator.clipboard.writeText(`${window.location.origin}/r/${activeToken}`);
                 alert('Link copiado para a área de transferência!');
               }}
               className="w-full py-3.5 bg-slate-900 text-white rounded-xl font-black text-xs uppercase tracking-widest hover:bg-slate-800 transition-all flex items-center justify-center gap-2 active:scale-95"
             >
               <Copy size={15} />
               Copiar Link
             </button>
             <button 
               onClick={handleRotateToken}
               disabled={isRotating}
               className="w-full py-3 bg-amber-500 text-white rounded-xl font-black text-xs uppercase tracking-widest hover:bg-amber-600 transition-all flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50"
             >
               {isRotating ? 'Gerando...' : 'Trocar QR Code'}
             </button>
          </div>
        </motion.div>

        {/* QR Code Card - Compras Portal */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-[3rem] border border-amber-200 shadow-xl p-8 flex flex-col items-center text-center group relative overflow-hidden"
        >
          {pendingPurchasesCount > 0 && (
            <div className="absolute top-0 right-0 px-4 py-1.5 bg-amber-500 text-slate-950 font-black text-[10px] uppercase tracking-widest rounded-bl-2xl">
              {pendingPurchasesCount} Pendente{pendingPurchasesCount > 1 ? 's' : ''}
            </div>
          )}

          <div className="size-14 bg-amber-500/10 text-amber-600 rounded-3xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
            <ShoppingBag size={28} />
          </div>
          <h3 className="text-lg font-black text-slate-900 tracking-tight mb-1">Requisição de Compras</h3>
          <p className="text-xs text-slate-500 font-medium mb-6">
            QR Code para solicitar materiais e equipamentos.
          </p>
          
          <div className="p-4 bg-amber-50/50 rounded-[2rem] border-2 border-amber-100 flex items-center justify-center mb-6 shadow-inner">
            <QRCodeSVG 
              value={`${window.location.origin}/compras/solicitar`} 
              size={150}
              level="H"
              includeMargin={false}
              className="rounded-xl"
            />
          </div>

          <div className="w-full space-y-2.5">
             <button 
               onClick={() => {
                 navigator.clipboard.writeText(`${window.location.origin}/compras/solicitar`);
                 alert('Link do formulário de compras copiado com sucesso!');
               }}
               className="w-full py-3.5 bg-amber-500 text-slate-950 font-black text-xs uppercase tracking-widest hover:bg-amber-400 transition-all flex items-center justify-center gap-2 active:scale-95 shadow-md shadow-amber-500/20"
             >
               <Copy size={15} />
               Copiar Link Compras
             </button>
             <Link 
               to="/compras"
               className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2"
             >
               <ShoppingBag size={15} />
               Gerenciar Pedidos ({pendingPurchasesCount})
             </Link>
          </div>
        </motion.div>

        {/* System Health / Info Card */}
        <div className="space-y-6 flex flex-col">
           <div className="bg-slate-900 rounded-[3rem] p-8 flex-1 relative overflow-hidden group flex flex-col justify-between">
              <div className="absolute -right-20 -top-20 size-64 bg-sesi-blue/20 rounded-full blur-3xl group-hover:bg-sesi-blue/30 transition-all" />
              <div className="relative z-10">
                <span className="px-3 py-1 bg-sesi-blue/20 text-sesi-blue rounded-full text-[10px] font-black uppercase tracking-widest">Controle de Aquisições</span>
                <h3 className="text-xl font-black text-white mt-4 leading-tight">
                  Aprovação de Materiais & PDF Oficial com Link
                </h3>
                <p className="text-slate-400 text-xs mt-3 leading-relaxed">
                  Professores solicitam itens com link de referência e justificativa. O Administrador aprova e emite o comprovante PDF de compra.
                </p>
              </div>

              <div className="relative z-10 pt-6">
                <Link 
                  to="/compras"
                  className="w-full py-3.5 bg-sesi-yellow text-slate-950 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-amber-400 transition-all flex items-center justify-center gap-2 shadow-lg shadow-sesi-yellow/20"
                >
                  PAINEL DE COMPRAS <ChevronRight size={16} />
                </Link>
              </div>
           </div>
        </div>
      </div>
    </motion.div>
  );
}
