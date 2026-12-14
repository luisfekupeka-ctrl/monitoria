import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/**
 * Fetches all rows from a Supabase table using range pagination so tables
 * with >1,000 rows are never silently truncated by PostgREST max_rows.
 */
export async function fetchAllRows<T = any>(
  table: string,
  select = '*',
  options?: { orderBy?: string; ascending?: boolean; pageSize?: number }
): Promise<{ data: T[]; error: any }> {
  const pageSize = options?.pageSize ?? 1000;
  const allRows: T[] = [];
  let from = 0;

  while (true) {
    let query = supabase.from(table).select(select).range(from, from + pageSize - 1);
    if (options?.orderBy) {
      query = query.order(options.orderBy, { ascending: options.ascending ?? true });
    }
    const { data, error } = await query;
    if (error) {
      return { data: allRows, error };
    }
    if (!data || data.length === 0) break;
    allRows.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return { data: allRows, error: null };
}
