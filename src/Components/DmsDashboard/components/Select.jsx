import { Select as AntSelect } from "antd";

/**
 * The app's antd Select, as on the Approval dashboard's chart filters (teal selected option
 * from the app theme). `height` lines it up with the controls beside it: 44px in the filter
 * bar and header, 36px next to a chart's expand button. options: [{ value, label }]
 */
const Select = ({ label, value, onChange, options, className = "", style, height = 44 }) => (
  <AntSelect
    aria-label={label}
    className={className}
    style={{ "--ant-select-height": `${height}px`, ...style }}
    value={value}
    onChange={onChange}
    options={options}
  />
);

export default Select;
