import { router } from "expo-router";
import { useState } from "react";

import { GroupCard } from "@/components/target/GroupCard";
import { TargetPickerSheet } from "@/components/target/TargetPickerSheet";
import type { TargetPickerSheetProps } from "@/components/target/TargetPickerSheet";
import type { Target } from "@/lib/target";

export type GroupCardPickerProps = Omit<TargetPickerSheetProps, "visible" | "selected" | "onSelect" | "onClose"> & {
  value: Target;
  onChange: (t: Target) => void;
  disabled?: boolean;
};

/** The group card plus its picker sheet, ready to drop into Thêm, Sửa and Mate. */
export function GroupCardPicker({
  value,
  onChange,
  disabled,
  onCreateGroup = () => router.push("/group/edit"),
  ...sheet
}: GroupCardPickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <GroupCard
        value={value}
        disabled={disabled}
        hasGroups={sheet.groups.length > 0}
        onPress={() => setOpen(true)}
        onCreateGroup={onCreateGroup}
      />
      <TargetPickerSheet
        {...sheet}
        onCreateGroup={onCreateGroup}
        visible={open}
        selected={value}
        onSelect={(t) => {
          onChange(t);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
