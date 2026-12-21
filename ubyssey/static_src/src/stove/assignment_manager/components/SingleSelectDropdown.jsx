import Select from 'react-select';



function SingleSelectDropdown({label, defaultState, state, setState, options, isClearable=false, disabled}) {
    let style = {};

    style = {
        ...style, 
        control: (base, state) => ({
        ...base,
        border: "none",
        backgroundColor: "#ecf2f7",
        cursor: state.isDisabled ? 'wait!important' : 'default',

        }),
        valueContainer: (base) => ({
        ...base,
        padding: "5px",
        }),
        selectContainer: (base) => ({
        ...base,
        marginTop: "-8px"
        }), 
        singleValue: (base) => ({
        ...base,
        padding: 5,
        color: "var(--ubyssey-blue)",
        fontWeight: "bold",
        textAlign: "center",
        }),
        container: (base, state) => ({
        ...base,
        backgroundColor: "#ecf2f7",
        height: "45px",
        margin: "4px",
        minWidth: "250px",
        pointerEvents: "auto",
        ":hover": {
            boxShadow: state.isDisabled ? "0 2px 9px rgba(255, 0, 0,.4)!important" : "",
        },

        })
    }
  

    return <div className="stove-component stove-component__select">
        { label ? <span className="stove-component--label">{label}</span> : <span></span> }
        <Select 
        options={options}
        value={ state }
        defaultValue={defaultState}
        isDisabled={disabled}
        disabled={disabled}
        onChange={(options) => options ? setState(options) : setState("")}
        styles={style}
        className='stove--query-item stove-dropdown--select'
        isClearable={isClearable}
        components={{
        placeholder: "Select..."} }/>
        </div>

}

export default SingleSelectDropdown;