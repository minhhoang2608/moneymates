// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from "./meta/_journal.json";
import m0000 from "./0000_init.sql";
import m0001 from "./0001_categories.sql";
import m0002 from "./0002_profile_bank_account.sql";
import m0003 from "./0003_transactions.sql";
import m0004 from "./0004_groups.sql";
import m0005 from "./0005_expense_shares.sql";
import m0006 from "./0006_settlement_payments.sql";
import m0007 from "./0007_preferences.sql";
import m0008 from "./0008_payment_app_enabled.sql";
import m0009 from "./0009_hand_offs.sql";
import m0010 from "./0010_receipt_source.sql";
import m0011 from "./0011_onboarding_completed_at.sql";
import m0012 from "./0012_category_spelling.sql";
import m0013 from "./0013_expense_bill_items.sql";
import m0014 from "./0014_latency_indexes.sql";
import m0015 from "./0015_lovely_power_man.sql";
import m0016 from "./0016_swift_hannibal_king.sql";
import m0017 from "./0017_wet_sumo.sql";

export default {
  journal,
  migrations: {
    m0000,
    m0001,
    m0002,
    m0003,
    m0004,
    m0005,
    m0006,
    m0007,
    m0008,
    m0009,
    m0010,
    m0011,
    m0012,
    m0013,
    m0014,
    m0015,
    m0016,
    m0017,
  },
};
