import { supabase } from "../lib/supabase.js";

export async function getWeeklyRanking(limit = 10) {
  const { data, error } = await supabase.rpc("get_weekly_ranking", {
    p_limit: limit,
  });
  if (error) throw error;
  return data || [];
}
