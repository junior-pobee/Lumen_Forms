import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://rzscnbieokanffsivacd.supabase.co";
const supabasePublishableKey = "sb_publishable_Ip0xFdbbCrmHuuMx3mJETw_7b-ZYIfE";

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});
