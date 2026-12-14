import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  FileUp, 
  FileDown, 
  Tag, 
  Search, 
  Edit2, 
  Trash2,
  X
} from 'lucide-react';
import { motion } from 'motion/react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Product, Beneficiary } from '../types';
import { cn, getLocalDateString } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';
import { supabase, fetchAllRows } from '../lib/supabase';

const PAGE_SIZE = 60;

export function Stock() {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const isAdmin = user?.role === 'admin';
  const [movementType, setMovementType] = useState<'in' | 'out'>('in');
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    fetchProducts();
    fetchBeneficiaries();
  }, []);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchTerm, categoryFilter, statusFilter]);

  const fetchProducts = async () => {
    setIsLoading(true);
    const { data, error } = await fetchAllRows<any>(
      'products',
      'id, name, category, code, quantity, min_quantity, unit',
      { orderBy: 'name', ascending: true }
    );
    if (error) {
      console.error('Erro ao carregar produtos:', error);
    }
    if (data) {
      setProducts(data.map(p => ({
        id: p.id,
        name: p.name,
        category: p.category,
        code: p.code,
        quantity: Number(p.quantity) || 0,
        minQuantity: Number(p.min_quantity) || 0,
        unit: p.unit || 'un'
      })));
    }
    setIsLoading(false);
  };

  const fetchBeneficiaries = async () => {
    const { data } = await supabase.from('professors').select('id, name, type').order('name');
    if (data) {
      setBeneficiaries(data as Beneficiary[]);
    }
  };

  const handleExportExcel = () => {
    try {
      // Prepare data for export with proper headers
      const exportData = products.map(p => ({
        'Nome': p.name,
        'Categoria': p.category,
        'Código': p.code,
        'Quantidade': p.quantity,
        'Unidade': p.unit,
        'Mínimo': p.minQuantity
      }));

      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Estoque");
      
      // Generate filename with date
      const date = getLocalDateString();
      XLSX.writeFile(wb, `estoque_sesi_${date}.xlsx`);
    } catch (err) {
      alert('Erro ao exportar Excel: Verifique se os dados estão carregados corretamente.');
    }
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Relatório de Estoque - Monitoria SESI", 14, 15);
    autoTable(doc, {
      head: [['Nome', 'Categoria', 'Código', 'Qtd', 'Mín']],
      body: products.map(p => [p.name, p.category, p.code, p.quantity, p.minQuantity]),
      startY: 20,
    });
    doc.save("estoque_sesi.pdf");
  };

  const handleImportExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data: any[] = XLSX.utils.sheet_to_json(ws);
        
        if (data.length === 0) {
          alert('Planilha vazia! Verifique o arquivo.');
          return;
        }

        // Flexible column mapping: accept PT or EN headers
        const mappedData = data.map((row: any) => {
          const name = row['Nome'] || row['nome'] || row['name'] || row['Name'] || row['NOME'] || row['Produto'] || row['produto'] || '';
          const category = row['Categoria'] || row['categoria'] || row['category'] || row['Category'] || row['CATEGORIA'] || 'Geral';
          const code = row['Código'] || row['codigo'] || row['code'] || row['Code'] || row['CODIGO'] || row['CÓDIGO'] || '';
          const quantity = Number(row['Quantidade'] || row['quantidade'] || row['quantity'] || row['Qtd'] || row['qtd'] || row['QTD'] || 0);
          const unit = row['Unidade'] || row['unidade'] || row['unit'] || row['Unit'] || row['UNIDADE'] || 'un';
          const minQuantity = Number(row['Mínimo'] || row['minimo'] || row['Minimo'] || row['min_quantity'] || row['Min'] || row['min'] || 0);

          const finalCode = code.toString().trim() || 'PRD-' + Math.random().toString(36).substring(2, 7).toUpperCase();

          return {
            id: Math.random().toString(36).substr(2, 9),
            name: name.toString().trim(),
            category: category.toString().trim(),
            code: finalCode,
            quantity: isNaN(quantity) ? 0 : quantity,
            unit: unit.toString().trim(),
            min_quantity: isNaN(minQuantity) ? 0 : minQuantity
          };
        }).filter(p => p.name !== ''); // remove rows without name

        if (mappedData.length === 0) {
          alert('Nenhum produto encontrado na planilha.\n\nSua planilha precisa ter pelo menos a coluna "Nome" (ou "name").\nColunas opcionais: Categoria, Código, Quantidade, Unidade, Mínimo.');
          return;
        }

        // Filter out duplicates by code (case-insensitive across all products)
        const existingCodes = new Set(products.map(p => (p.code || '').trim().toUpperCase()).filter(Boolean));
        const newItems = mappedData.filter(p => !p.code || !existingCodes.has(p.code.trim().toUpperCase()));
        const skipped = mappedData.length - newItems.length;

        if (newItems.length === 0) {
          alert(`Todos os ${mappedData.length} produtos da planilha já existem no sistema.`);
          return;
        }

        // Insert in batches of 50
        let inserted = 0;
        for (let i = 0; i < newItems.length; i += 50) {
          const batch = newItems.slice(i, i + 50);
          const { error } = await supabase.from('products').insert(batch);
          if (error) {
            alert(`Erro ao importar lote ${Math.floor(i/50)+1}: ${error.message}`);
            break;
          }
          inserted += batch.length;
        }

        fetchProducts();
        
        let msg = `✅ Importação concluída!\n\n📥 ${inserted} produtos importados com sucesso.`;
        if (skipped > 0) msg += `\n⏭️ ${skipped} duplicados ignorados (já existiam).`;
        alert(msg);
      } catch (err: any) {
        alert('Erro ao ler planilha: ' + err.message);
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return products.filter(p => {
      const name = p.name || '';
      const code = p.code || '';
      const matchesSearch = !term || name.toLowerCase().includes(term) || code.toLowerCase().includes(term);
      const matchesCategory = !categoryFilter || p.category === categoryFilter;
      const matchesStatus = !statusFilter || 
                           (statusFilter === 'low' && p.quantity <= (p.minQuantity ?? 0)) ||
                           (statusFilter === 'normal' && p.quantity > (p.minQuantity ?? 0));
      return matchesSearch && matchesCategory && matchesStatus;
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [products, searchTerm, categoryFilter, statusFilter]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );

  const categories = useMemo(
    () => Array.from<string>(new Set(products.map(p => p.category).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [products]
  );

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-slate-900 tracking-tight">Estoque de Produtos</h2>
          <p className="text-slate-500 mt-1">Gerencie a disponibilidade de itens e níveis críticos em tempo real.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {isAdmin && (
            <>
              <button 
                onClick={() => { setEditingProduct(null); setIsModalOpen(true); }}
                className="flex items-center gap-2 bg-sesi-yellow text-slate-900 px-5 py-2.5 rounded-xl font-bold text-sm shadow-sm hover:bg-amber-400 transition-all"
              >
                <Plus size={18} />
                Adicionar produto
              </button>
              <label className="flex items-center gap-2 bg-white border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl font-bold text-sm hover:bg-slate-50 transition-all cursor-pointer">
                <FileUp size={18} />
                Importar Excel
                <input type="file" className="hidden" accept=".xlsx, .xls" onChange={handleImportExcel} />
              </label>
            </>
          )}
          <button 
            onClick={handleExportExcel}
            className="flex items-center gap-2 bg-white border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl font-bold text-sm hover:bg-slate-50 transition-all"
          >
            <FileDown size={18} />
            Exportar Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="md:col-span-2 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input 
            type="text" 
            placeholder="Buscar por nome ou código..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchTerm) {
                const match = products.find(p => p.code === searchTerm);
                if (match) {
                  setEditingProduct(match);
                  setMovementType('out');
                  setIsMovementModalOpen(true);
                  setSearchTerm('');
                }
              }
            }}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border-none rounded-xl focus:ring-2 focus:ring-sesi-blue/20 text-sm"
          />
        </div>
        <select 
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-full py-2 bg-slate-50 border-none rounded-xl focus:ring-2 focus:ring-sesi-blue/20 text-sm text-slate-600"
        >
          <option value="">Todas as Categorias</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select 
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full py-2 bg-slate-50 border-none rounded-xl focus:ring-2 focus:ring-sesi-blue/20 text-sm text-slate-600 font-medium"
        >
          <option value="">Status do Estoque</option>
          <option value="low" className="text-red-500">Estoque Baixo</option>
          <option value="normal" className="text-green-500">Normal</option>
        </select>
      </div>

      {/* Products - Cards on mobile, Table on desktop */}
      <div className="space-y-6">
        {isLoading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-sm font-medium">
            Carregando estoque...
          </div>
        ) : isDesktop ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Produto</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Categoria</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Quantidade</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Mínima</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleProducts.map((product) => (
                <tr
                  key={product.id}
                  className="hover:bg-slate-50/50 transition-colors"
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="size-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                        <Tag size={20} />
                      </div>
                      <div>
                        <p className="font-semibold text-sm text-slate-900 leading-tight">{product.name}</p>
                        <p className="text-xs text-slate-500">REF: {product.code}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-600">{product.category}</td>
                  <td className={cn(
                    "px-6 py-4 text-sm font-bold text-center",
                    product.quantity <= (product.minQuantity ?? 0) ? "text-red-600" : "text-slate-900"
                  )}>
                    {product.quantity} {product.unit}
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-500 text-center">{product.minQuantity}</td>
                  <td className="px-6 py-4">
                    <span className={cn(
                      "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold",
                      product.quantity <= (product.minQuantity ?? 0) 
                        ? "bg-red-50 text-red-600" 
                        : "bg-emerald-50 text-emerald-600"
                    )}>
                      {product.quantity <= (product.minQuantity ?? 0) ? 'Baixo' : 'Normal'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                       {isAdmin && (
                        <button 
                          onClick={() => {
                            const printWindow = window.open('', '_blank');
                            if (printWindow) {
                              printWindow.document.write(`
                                <html>
                                  <head><title>Etiqueta ${product.code}</title></head>
                                  <body style="display:flex;flex-direction:column;align-items:center;justify-center;font-family:sans-serif;padding:20px;">
                                    <div style="border:2px solid black;padding:20px;text-align:center;">
                                      <h2 style="margin:0 0 10px 0;font-size:24px;">SESI MONITORIA</h2>
                                      <div id="qrcode" style="margin: 10px auto;"></div>
                                      <p style="font-weight:bold;margin:10px 0 0 0;font-size:18px;">${product.name}</p>
                                      <p style="margin:5px 0 0 0;font-family:monospace;font-size:14px;">${product.code}</p>
                                    </div>
                                    <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
                                    <script>
                                      new QRCode(document.getElementById("qrcode"), {
                                        text: "${product.code}",
                                        width: 128,
                                        height: 128
                                      });
                                      setTimeout(() => window.print(), 500);
                                    </script>
                                  </body>
                                </html>
                              `);
                              printWindow.document.close();
                            }
                          }}
                          className="p-2 text-slate-400 hover:text-sesi-yellow transition-colors"
                          title="Imprimir Etiqueta"
                        >
                          <FileUp size={16} />
                        </button>
                      )}
                      <button 
                        onClick={() => { 
                          setEditingProduct(product);
                          setMovementType('in');
                          setIsMovementModalOpen(true); 
                        }}
                        className="p-2 text-emerald-500 hover:bg-emerald-50 rounded-lg transition-all"
                        title="Dar Entrada"
                      >
                        <Plus size={16} />
                      </button>
                      <button 
                        onClick={() => { 
                          setEditingProduct(product); 
                          setMovementType('out');
                          setIsMovementModalOpen(true); 
                        }}
                        className="p-2 text-orange-500 hover:bg-orange-50 rounded-lg transition-all"
                        title="Dar Saída"
                      >
                        <X size={16} />
                      </button>
                      {isAdmin && (
                        <div className="flex gap-1 border-l border-slate-100 pl-2 ml-1">
                          <button 
                            onClick={() => { setEditingProduct(product); setIsModalOpen(true); }}
                            className="p-2 text-slate-400 hover:text-sesi-blue transition-colors"
                            title="Editar Produto"
                          >
                            <Edit2 size={16} />
                          </button>
                          <button 
                            onClick={async () => {
                              if (confirm(`Deseja excluir o produto ${product.name}?`)) {
                                const { error } = await supabase.from('products').delete().eq('id', product.id);
                                if (!error) {
                                  setProducts(prev => prev.filter(p => p.id !== product.id));
                                } else {
                                  alert('Erro ao excluir: ' + error.message);
                                }
                              }
                            }}
                            className="p-2 text-slate-400 hover:text-red-500 transition-colors"
                            title="Excluir Produto"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {visibleProducts.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-400 text-sm font-medium">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-4">
            <p className="text-xs text-slate-500">
              Exibindo {visibleProducts.length} de {filteredProducts.length} produtos (total no estoque: {products.length})
            </p>
            {visibleProducts.length < filteredProducts.length && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Carregar mais (+{Math.min(PAGE_SIZE, filteredProducts.length - visibleProducts.length)})
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredProducts.length)}
                  className="px-3 py-1.5 bg-slate-200/70 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors"
                >
                  Mostrar todos
                </button>
              </div>
            )}
          </div>
        </div>
        ) : (
        <div className="space-y-4 pb-32">
          {visibleProducts.map((product) => (
            <div
              key={product.id}
              className="bg-white rounded-3xl border border-slate-200 shadow-sm relative overflow-visible"
            >
              <div className="p-5">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-lg shadow-slate-900/10">
                      <Tag size={20} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-black text-sm text-slate-900 leading-tight truncate uppercase tracking-tight">{product.name}</p>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-0.5">REF: {product.code}</p>
                    </div>
                  </div>
                  <span className={cn(
                    "inline-flex items-center px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest shrink-0 border",
                    product.quantity <= (product.minQuantity ?? 0) 
                      ? "bg-rose-50 text-rose-600 border-rose-100" 
                      : "bg-emerald-50 text-emerald-600 border-emerald-100"
                  )}>
                    {product.quantity <= (product.minQuantity ?? 0) ? 'Baixo' : 'Normal'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-5">
                  <div className="bg-slate-50 rounded-2xl p-3 text-center border border-slate-100">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 leading-none">Categoria</p>
                    <p className="text-[10px] font-black text-slate-700 truncate uppercase">{product.category}</p>
                  </div>
                  <div className="bg-slate-50 rounded-2xl p-3 text-center border border-slate-100 hover:bg-slate-100 transition-colors">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 leading-none">Estoque</p>
                    <p className={cn(
                      "text-sm font-black",
                      product.quantity <= (product.minQuantity ?? 0) ? "text-rose-600" : "text-slate-900"
                    )}>
                      {product.quantity}<span className="text-[9px] text-slate-400 ml-0.5">{product.unit}</span>
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-2xl p-3 text-center border border-slate-100">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 leading-none">Mínimo</p>
                    <p className="text-sm font-black text-slate-500">{product.minQuantity}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                  <div className="flex flex-1 gap-2">
                     <button 
                      onClick={() => { 
                        setEditingProduct(product);
                        setMovementType('in');
                        setIsMovementModalOpen(true); 
                      }}
                      className="flex-1 flex items-center justify-center gap-2 py-4 bg-emerald-50 text-emerald-600 rounded-2xl font-black text-[10px] uppercase tracking-widest active:scale-95 transition-all shadow-sm"
                    >
                      <Plus size={16} />
                      Entrada
                    </button>
                    <button 
                      onClick={() => { 
                        setEditingProduct(product); 
                        setMovementType('out');
                        setIsMovementModalOpen(true); 
                      }}
                      className="flex-1 flex items-center justify-center gap-2 py-4 bg-orange-50 text-orange-600 rounded-2xl font-black text-[10px] uppercase tracking-widest active:scale-95 transition-all shadow-sm"
                    >
                      <X size={16} />
                      Saída
                    </button>
                  </div>
                  
                  {isAdmin && (
                    <div className="flex gap-2">
                      <button 
                        onClick={() => { setEditingProduct(product); setIsModalOpen(true); }}
                        className="size-12 flex items-center justify-center bg-slate-50 text-slate-400 rounded-2xl active:scale-95 transition-all"
                      >
                        <Edit2 size={18} />
                      </button>
                      <button 
                        onClick={async () => {
                          if (confirm(`Excluir ${product.name}?`)) {
                            const { error } = await supabase.from('products').delete().eq('id', product.id);
                            if (!error) {
                              setProducts(prev => prev.filter(p => p.id !== product.id));
                            } else {
                              alert('Erro ao excluir: ' + error.message);
                            }
                          }
                        }}
                        className="size-12 flex items-center justify-center bg-slate-50 text-slate-400 rounded-2xl active:scale-95 transition-all"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
          {visibleProducts.length < filteredProducts.length && (
            <div className="flex justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 shadow-sm"
              >
                Carregar mais ({visibleProducts.length}/{filteredProducts.length})
              </button>
            </div>
          )}
          {filteredProducts.length === 0 && (
            <div className="py-20 text-center text-slate-300 font-bold italic">
              Nenhum produto encontrado.
            </div>
          )}
        </div>
        )}
      </div>

      {isMovementModalOpen && editingProduct && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className={cn(
              "p-6 border-b border-slate-100 flex items-center justify-between",
              movementType === 'in' ? "bg-emerald-50" : "bg-orange-50"
            )}>
              <div>
                <h3 className={cn(
                  "text-xl font-black",
                  movementType === 'in' ? "text-emerald-700" : "text-orange-700"
                )}>
                  {movementType === 'in' ? 'Entrada de Estoque' : 'Saída de Estoque'}
                </h3>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">{editingProduct.name}</p>
              </div>
              <button onClick={() => setIsMovementModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={24} />
              </button>
            </div>
            <form className="p-6 space-y-6" onSubmit={async (e) => {
              e.preventDefault();
              if (isSubmitting) return;
              const formData = new FormData(e.currentTarget);
              const quantity = Number(formData.get('quantity'));
              const beneficiaryId = formData.get('beneficiaryId') as string;
              
              const newQuantity = movementType === 'in' 
                ? editingProduct.quantity + quantity 
                : editingProduct.quantity - quantity;

              if (newQuantity < 0) {
                alert('Quantidade insuficiente em estoque!');
                return;
              }

              const beneficiary = beneficiaries.find(b => b.id === beneficiaryId);

              setIsSubmitting(true);
              try {
                const { error: updateError } = await supabase.from('products')
                  .update({ quantity: newQuantity })
                  .eq('id', editingProduct.id);
                  
                if (updateError) {
                  alert('Erro ao atualizar produto: ' + updateError.message);
                  return;
                }

                const { error: logError } = await supabase.from('stock_movements').insert({
                  id: Date.now().toString(),
                  product_id: editingProduct.id,
                  product_name: editingProduct.name,
                  type: movementType,
                  quantity: quantity,
                  date: new Date().toISOString(),
                  operator_name: user?.name || 'Monitor',
                  beneficiary_name: beneficiary?.name || 'Geral'
                });
                
                if (logError) {
                  alert('Aviso: Estoque atualizado, mas erro ao registrar histórico: ' + logError.message);
                }
                
                setProducts(prev => prev.map(p => p.id === editingProduct.id ? { ...p, quantity: newQuantity } : p));
                setIsMovementModalOpen(false);
                setSelectedBeneficiaryId('');
              } finally {
                setIsSubmitting(false);
              }
            }}>
              <div className="space-y-3">
                <label className="text-xs font-black text-slate-400 uppercase tracking-widest">Quantidade ({editingProduct.unit})</label>
                <input 
                  name="quantity" 
                  type="number" 
                  min="1"
                  required 
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  className="w-full h-14 px-4 bg-slate-50 border-slate-100 rounded-2xl focus:ring-2 focus:ring-sesi-blue/20 outline-none text-2xl font-black text-center" 
                />
                <p className="text-center text-xs text-slate-400">Estoque atual: <span className="font-bold">{editingProduct.quantity}</span></p>
              </div>

              {movementType === 'out' && (
                <div className="space-y-3">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest">Destino (Pessoa ou Local)</label>
                  <select 
                    name="beneficiaryId"
                    value={selectedBeneficiaryId}
                    onChange={(e) => setSelectedBeneficiaryId(e.target.value)}
                    required
                    className="w-full h-12 px-4 bg-slate-50 border-slate-100 rounded-xl focus:ring-2 focus:ring-sesi-blue/20 outline-none text-sm font-bold text-slate-700"
                  >
                    <option value="">Selecione o destino...</option>
                    {beneficiaries.map(b => (
                      <option key={b.id} value={b.id}>{b.name} ({b.type})</option>
                    ))}
                  </select>
                </div>
              )}
              
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setIsMovementModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-700 font-bold rounded-2xl hover:bg-slate-200 transition-all">
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmitting}
                  className={cn(
                    "flex-1 py-4 text-white font-black rounded-2xl transition-all shadow-lg disabled:opacity-50",
                    movementType === 'in' 
                      ? "bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/20" 
                      : "bg-orange-500 hover:bg-orange-600 shadow-orange-500/20"
                  )}
                >
                  {isSubmitting ? 'Salvando...' : `Confirmar ${movementType === 'in' ? 'Entrada' : 'Saída'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-end md:items-center justify-center z-50 p-0 md:p-4">
          <div className="bg-white w-full max-w-lg rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden max-h-[90dvh] md:max-h-none overflow-y-auto">
            <div className="p-4 md:p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <h3 className="text-lg md:text-xl font-bold text-slate-900">
                {editingProduct ? 'Editar Produto' : 'Novo Produto'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={24} />
              </button>
            </div>
            <form className="p-4 md:p-6 space-y-4" onSubmit={async (e) => {
              e.preventDefault();
              if (isSubmitting) return;

              const formData = new FormData(e.currentTarget);
              const data = Object.fromEntries(formData.entries());
              const name = (data.name as string || '').trim();
              const category = (data.category as string || '').trim().toUpperCase();
              const code = (data.code as string || '').trim().toUpperCase();
              const unit = (data.unit as string || 'un').trim() || 'un';
              const quantity = Number(data.quantity);
              const minQuantity = Number(data.minQuantity);

              const pId = editingProduct ? editingProduct.id : Date.now().toString();

              const codeConflict = products.find(
                p => p.id !== pId && (p.code || '').trim().toUpperCase() === code
              );
              if (codeConflict) {
                alert(`Já existe um produto cadastrado com o código ${code} (${codeConflict.name}).`);
                return;
              }

              if (!editingProduct) {
                const nameConflict = products.find(
                  p => (p.name || '').trim().toLowerCase() === name.toLowerCase()
                );
                if (nameConflict && !confirm(`Já existe um produto chamado "${nameConflict.name}" (REF: ${nameConflict.code}). Deseja cadastrar mesmo assim?`)) {
                  return;
                }
              }

              const sbPayload = {
                id: pId,
                name,
                category,
                code,
                quantity,
                min_quantity: minQuantity,
                unit
              };

              setIsSubmitting(true);
              try {
                if (editingProduct) {
                  const { error } = await supabase.from('products').update(sbPayload).eq('id', pId);
                  if (error) {
                    alert('Erro ao atualizar produto: ' + error.message);
                    return;
                  }
                  setProducts(prev => prev.map(p => p.id === pId ? {
                    id: pId,
                    name,
                    category,
                    code,
                    quantity,
                    minQuantity,
                    unit
                  } : p));
                } else {
                  const { error } = await supabase.from('products').insert(sbPayload);
                  if (error) {
                    alert('Erro ao cadastrar produto: ' + error.message);
                    return;
                  }
                  setProducts(prev => [...prev, {
                    id: pId,
                    name,
                    category,
                    code,
                    quantity,
                    minQuantity,
                    unit
                  }]);
                }
                
                setIsModalOpen(false);
              } finally {
                setIsSubmitting(false);
              }
            }}>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700">Nome do Produto</label>
                <input name="name" defaultValue={editingProduct?.name} required className="w-full px-4 py-2 bg-slate-50 border-slate-100 rounded-xl focus:ring-2 focus:ring-sesi-blue/20 outline-none" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-700">Categoria</label>
                  <input name="category" list="stock-categories-list" defaultValue={editingProduct?.category} required className="w-full px-4 py-2 bg-slate-50 border-slate-100 rounded-xl focus:ring-2 focus:ring-sesi-blue/20 outline-none" />
                  <datalist id="stock-categories-list">
                    {categories.map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <label className="text-sm font-semibold text-slate-700">Código</label>
                    <button 
                      type="button"
                      onClick={() => {
                        const used = new Set(products.map(p => (p.code || '').trim().toUpperCase()));
                        let randomCode = '';
                        do {
                          randomCode = 'P' + Math.floor(1000 + Math.random() * 9000);
                        } while (used.has(randomCode));
                        const codeInput = document.getElementsByName('code')[0] as HTMLInputElement;
                        if (codeInput) codeInput.value = randomCode;
                      }}
                      className="text-[10px] font-black text-sesi-blue hover:underline uppercase tracking-widest"
                    >
                      Gerar Código
                    </button>
                  </div>
                  <input name="code" defaultValue={editingProduct?.code} required className="w-full px-4 py-2 bg-slate-50 border-slate-100 rounded-xl focus:ring-2 focus:ring-sesi-blue/20 outline-none" placeholder="Bip o código ou gere um..." />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-700">Qtd Atual</label>
                  <input name="quantity" type="number" defaultValue={editingProduct?.quantity} required className="w-full px-4 py-2 bg-slate-50 border-slate-100 rounded-xl focus:ring-2 focus:ring-sesi-blue/20 outline-none" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-700">Qtd Mínima</label>
                  <input name="minQuantity" type="number" defaultValue={editingProduct?.minQuantity} required className="w-full px-4 py-2 bg-slate-50 border-slate-100 rounded-xl focus:ring-2 focus:ring-sesi-blue/20 outline-none" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-700">Unidade</label>
                  <input name="unit" defaultValue={editingProduct?.unit || 'un'} required className="w-full px-4 py-2 bg-slate-50 border-slate-100 rounded-xl focus:ring-2 focus:ring-sesi-blue/20 outline-none" />
                </div>
              </div>
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-3 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 transition-all">
                  Cancelar
                </button>
                {editingProduct && (
                  <button 
                    type="button"
                    onClick={() => {
                      const printWindow = window.open('', '_blank');
                      if (printWindow) {
                        printWindow.document.write(`
                          <html>
                            <head><title>Etiqueta ${editingProduct.code}</title></head>
                            <body style="display:flex;flex-direction:column;align-items:center;justify-center;font-family:sans-serif;padding:20px;">
                              <div style="border:2px solid black;padding:20px;text-align:center;">
                                <h2 style="margin:0 0 10px 0;font-size:24px;">SESI MONITORIA</h2>
                                <svg id="barcode"></svg>
                                <p style="font-weight:bold;margin:10px 0 0 0;font-size:18px;">${editingProduct.name}</p>
                              </div>
                              <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
                              <script>
                                JsBarcode("#barcode", "${editingProduct.code}", {
                                  format: "CODE128",
                                  displayValue: true,
                                  width: 2,
                                  height: 60,
                                  margin: 10,
                                  fontSize: 16
                                });
                                setTimeout(() => window.print(), 500);
                              </script>
                            </body>
                          </html>
                        `);
                        printWindow.document.close();
                      }
                    }}
                    className="flex-1 py-3 bg-emerald-50 text-emerald-600 font-bold rounded-xl hover:bg-emerald-100 transition-all border border-emerald-200"
                  >
                    Etiqueta
                  </button>
                )}
                <button type="submit" disabled={isSubmitting} className="flex-1 py-3 bg-sesi-yellow text-slate-900 font-bold rounded-xl hover:bg-amber-400 transition-all shadow-lg shadow-sesi-yellow/20 disabled:opacity-50">
                  {isSubmitting ? 'Salvando...' : 'Salvar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </motion.div>
  );
}
