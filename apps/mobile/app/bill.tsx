import { Redirect, useLocalSearchParams } from "expo-router";

/** Old full-screen page: deep links now open the shared "Thêm chi tiêu" sheet in this mode. */
export default function LegacyBillRedirect() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  return (
    <Redirect href={{ pathname: "/transaction/new", params: { mode: "bill", ...(groupId ? { groupId } : {}) } }} />
  );
}
