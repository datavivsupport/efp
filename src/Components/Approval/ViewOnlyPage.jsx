import { useEffect, useLayoutEffect, useRef } from "react";
import { Alert, Button, ConfigProvider } from "antd";
import { useNavigate } from "react-router";
import { enterViewOnly } from "../../utils/viewOnly";
import { OVERVIEW_PATH } from "./utils/confirmAction";
import Styles from "./ViewOnlyPage.module.css";

// Anything that could change the job. Card headers, tabs and text are not in here, so sections
// still open and text can be selected and copied.
const CONTROLS =
  'button, input, textarea, select, label, [role="button"], [role="combobox"], [role="switch"], ' +
  ".ant-select, .ant-picker, .ant-upload, .ant-checkbox-wrapper, .ant-radio-wrapper, .ant-input-number";
// Document preview buttons, marked data-preview in the pages: the one control that only looks.
// The page's Cancel, marked data-leave: it only leaves the page, so it stays enabled.
const PREVIEW = "[data-preview], [data-leave]";
const TABS = ".ant-tabs-nav";
const READING_KEYS = ["Tab", "Escape", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"];

const isAllowed = (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return true;
  if (target.closest(PREVIEW) || target.closest(TABS) || !target.closest(CONTROLS)) return true;
  return event.type === "keydown" && (READING_KEYS.includes(event.key) || event.ctrlKey || event.metaKey);
};

const guard = (event) => {
  if (isAllowed(event)) return;
  event.preventDefault();
  event.stopPropagation();
};
const block = (event) => {
  event.preventDefault();
  event.stopPropagation();
};

/**
 * A job page for a user who may look but not act: the same page, with a banner and every control
 * disabled. componentDisabled covers the controls that do not set `disabled` themselves; the pages
 * compute it for many, so clicks and keys on controls are also stopped here, before they arrive.
 */
const ViewOnlyPage = ({ reason, children }) => {
  const navigate = useNavigate();
  const page = useRef(null);

  // Layout effect: on before the page's own effects run.
  useLayoutEffect(() => enterViewOnly(), []);

  useEffect(() => {
    const node = page.current;
    const listeners = [
      ...["click", "dblclick", "mousedown", "keydown"].map((type) => [type, guard]),
      ...["beforeinput", "paste", "cut", "drop", "submit"].map((type) => [type, block]),
    ];
    listeners.forEach(([type, handler]) => node.addEventListener(type, handler, true));
    return () => listeners.forEach(([type, handler]) => node.removeEventListener(type, handler, true));
  }, []);

  return (
    <>
      <Alert
        className={Styles.banner}
        type="info"
        showIcon
        title={`View only: ${reason}`}
        action={
          <Button size="small" onClick={() => navigate(OVERVIEW_PATH)}>
            Back to Dashboard
          </Button>
        }
      />
      <div ref={page} className={Styles.page}>
        <ConfigProvider componentDisabled>{children}</ConfigProvider>
      </div>
    </>
  );
};

export default ViewOnlyPage;
