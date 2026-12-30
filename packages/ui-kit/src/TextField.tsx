/**
 * The native plain text field (#287; packages/ui-kit/native-catalog.md › Component table, «Search
 * field»): an ink underline with no box, the text at the row title's size and a gray placeholder,
 * its spoken name. Disabled, it takes no text and draws the kit's dashed gray outline around its
 * gray text, as every control that cannot act (#233), so a disabled field with text never reads as an
 * empty one, whose underline is solid and has no box (#287's audit). The outline lies over the field,
 * a little outside it, so the text stays where the enabled field puts it (#287's second audit).
 */
import React from 'react';
import {StyleSheet, TextInput, View} from 'react-native';
import {metrics} from './metrics';
import {shared} from './styles';

export type TextFieldProps = {
  value: string;
  onChangeText: (text: string) => void;
  /** The gray words in an empty field and its spoken name. */
  placeholder: string;
  onSubmit?: () => void;
  disabled?: boolean;
};

/** The `nativeID` of the field's underline box, which tests find it by. */
export const TEXT_FIELD_ID = 'text-field';

export function TextField({value, onChangeText, placeholder, onSubmit, disabled = false}: TextFieldProps): React.JSX.Element {
  return (
    <View nativeID={TEXT_FIELD_ID} style={[styles.field, disabled && styles.disabled]}>
      {disabled && <View testID="off-outline" style={styles.offOutline} />}
      <TextInput
        accessibilityLabel={placeholder}
        accessibilityState={{disabled}}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={metrics.placeholder}
        selectionColor={metrics.selection}
        editable={!disabled}
        style={[shared.text, styles.input, disabled && shared.disabledText]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {minHeight: metrics.controlHeight, justifyContent: 'flex-end', borderBottomWidth: metrics.border, borderColor: metrics.ink},
  disabled: {borderBottomWidth: 0},
  offOutline: {
    ...StyleSheet.absoluteFillObject,
    ...shared.disabledOutline,
    backgroundColor: undefined,
    left: -metrics.controlPadding / 2,
    right: -metrics.controlPadding / 2,
    borderWidth: metrics.border,
  },
  // The text takes the field's full height, so the whole field is its touch target.
  input: {minHeight: metrics.touchTarget, padding: 0},
});
