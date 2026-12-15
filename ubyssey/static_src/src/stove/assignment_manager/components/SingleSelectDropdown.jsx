import { widget } from '@handlewithcare/react-prosemirror';
import { CheckboxOutline, SquareOutline } from 'react-ionicons'
import Select from 'react-select';



function SingleSelectDropdown({label, defaultState, state, setState, options, disabled}) {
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
        height: "45px",
        margin: "4px",
        minWidth: "250px",
        pointerEvents: "auto",
        ":hover": {
            boxShadow: state.isDisabled ? "0 2px 9px rgba(255, 0, 0,.4)!important" : "",
        },

        })
    }
  

    return <Select 
        options={options}
        value={ state }
        defaultValue={defaultState}
        isDisabled={disabled}
        disabled={disabled}
        onChange={setState}
        styles={style}
        className='stove--query-item'
        components={{
        placeholder: "Select..."} }/>

}

export default SingleSelectDropdown;