import { StyleSheet, Text, View } from "react-native";

import { GradientFill } from "@/components/GradientButton";
import type { GroupMember } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { memberColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export const memberName = (m: GroupMember) => (m.isMe ? vi.groups.me : m.displayName);

/** 28 px initial. Colours follow the member order; "Tôi" uses the gradient. `gradientId` must be unique on screen. */
export function MemberAvatar({
  member,
  members,
  gradientId,
  testID,
}: {
  member: GroupMember;
  members: GroupMember[];
  gradientId: string;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const index = members.filter((m) => !m.isMe).findIndex((m) => m.id === member.id);
  return (
    <View
      testID={testID}
      style={[styles.avatar, !member.isMe && { backgroundColor: memberColors[index % memberColors.length] }]}
    >
      {member.isMe ? <GradientFill id={gradientId} /> : null}
      <Text style={styles.text}>{(memberName(member).trim()[0] ?? "?").toLocaleUpperCase("vi")}</Text>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    avatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 2,
      borderColor: colors.surface,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    text: { fontFamily: fontFamily.bold, fontSize: fontSize.tab, color: colors.onPrimary },
  });
