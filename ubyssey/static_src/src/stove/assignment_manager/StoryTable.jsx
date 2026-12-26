import { useState, useEffect } from "react";

import MoreArticlesButton, {ORDER, QUERY_TYPE} from "./MoreArticlesButton.jsx";

import { HeadsetOutline, PrintOutline, ImageOutline, BrushOutline, VideocamOutline,PencilOutline, Eye, LockClosed, LockOpen} from 'react-ionicons'

import Skeleton from 'react-loading-skeleton'
import 'react-loading-skeleton/dist/skeleton.css'

import Deadline, {getDeadlineIcon, getEarliestUncompletedDeadline, getDeadlineByDescription} from "./Deadline.jsx";
import DateInput from "./DateInput.jsx";
import deadlineOptions from './DeadlineOptions.json'
import {updateArticleStatus, updateAuthors, updateBeat, updateDeadline} from "./remoteManagement.js";
import BeatSelect from "./BeatSelect.jsx";
import {LinkOpenButton} from "./LinkInput.jsx";
import AuthorsSelect, {authorListContainsUser} from "./AuthorSelect.jsx";
import ArticleStatus from "./ArticleStatus.jsx";
import statuses from './statuses.json'
import {SIDEBAR_TYPES} from "./StorySidebar.jsx";
import { Tooltip } from "react-tooltip";
import LabelledToggle from "./components/LabelledToggle.jsx";
import SingleSelectDropdown from "./components/SingleSelectDropdown.jsx";
import TextInput from "./components/TextInput.jsx";

function ArticleRow({page, updatePage, selectedArticleId, setSelectedArticleId, setActiveSidebar}) {

    const lockedStatus = page.limited_access && (!userGroups.includes("Senior Masthead") && !authorListContainsUser(page.article_authors, currentUser))

    function setSidebar(mode) {
      setSelectedArticleId(page.pk)
      setActiveSidebar(mode)
    }

    let earliestIncompleteDeadline = getEarliestUncompletedDeadline(page)
    if (earliestIncompleteDeadline == null) {
      earliestIncompleteDeadline = getDeadlineByDescription(page, deadlineOptions.DRAFT_IN)
      if (earliestIncompleteDeadline == null) {
        earliestIncompleteDeadline = {description: deadlineOptions.DRAFT_IN, date: null}
      }
    }

    return <article class={`article-row article-row--story article-status_${page.article_status} ${page.pk == selectedArticleId ? 'article-row__selected' : ''}`}>
      <div class="article-row--story__item article-row__top">
        <div className="article-row__top--button-panel">
                { !lockedStatus ? <>
                  <button className="slug-cell--edit-button" onClick={() => setSidebar(SIDEBAR_TYPES.EDIT)}><PencilOutline
                    color={'#00000'} 
                    height={"18px"}
                    width={"18px"}
                  /></button>
                  <button className="slug-cell--preview-button" onClick={() => setSidebar(SIDEBAR_TYPES.PREVIEW)}><Eye 
                    className
                    height={"18px"}
                    width={"18px"}/>
                  </button>
                  
                  <LinkOpenButton url={page.assignment_folder} className={"slug-cell--hyperlink-open"} iconSize={"18px"}/>
                  { page.limited_access &&
                    <LockOpen height={"18px"} width={"18px"} color={"#257e4d"}/>
                  }
                  </>
                  :
                  <LockClosed
                  height={"18px"}
                    width={"18px"}
                    color={"#dc4f3e"}/>
                }
              </div>
              
        <strong><a className={`article-row__top--link ${lockedStatus && 'article-row__top--link-disabled'}`} target="_blank" href={ lockedStatus || `${articleUrl.replace("1918", page.pk)}`}>
              {page["title"]}
              </a>
              </strong>
      </div>
      <div class="article-row--story__item article-row__authors">
        <AuthorsSelect 
              disabled = {page.live || lockedStatus}
              currentAuthors={page.article_authors} 
              handleUpdateAuthors={(newAuthorList) => updateAuthors(page, newAuthorList, statuses[page.article_status].role, updatePage)}
              authorType={statuses[page.article_status].role}
              isPublished={page.live}
              />
      </div>
      <div class="article-row--story__item article-row__deadline">
       <div className="deadline-cell--container">
              <DateInput className='deadline-cell--date-input' date={earliestIncompleteDeadline.date} handleUpdateDate={(newDate) => updateDeadline(page, {date: newDate, description: earliestIncompleteDeadline.description, completed: false}, updatePage)} disabled={page.live || lockedStatus}/> 
                 <div className='deadline-cell--extended-indicator' data-tooltip-id={`deadline-additional-${page.pk}`}>{getDeadlineIcon(earliestIncompleteDeadline)}</div>
              </div>
              
              <Tooltip
                id={`deadline-additional-${page.pk}`}
                place={'right'}
                style={{ 
                  backgroundColor: "#f6f6f6", 
                  color: "black", 
                  width: "300px", 
                  filter: 'drop-shadow(0px 4px 8px rgba(0, 0, 0, 0.2))',
                  zIndex: 100
                }}
                opacity={0.98}
                delayHide={150}
              >
                { page.deadline_list.length != 0 ?
                <Deadline
                  page={page}
                  updatePage={updatePage}
                  />
                  
                  : "Add a deadline for when this story's draft should be submitted" }
              </Tooltip>
      </div>
      <div class="article-row--story__item article-row__beat">
        <BeatSelect beat={page.category_page} updateBeat={(newBeat) => updateBeat(page, newBeat, updatePage)} disabled={page.live || lockedStatus}/>
      </div>
      <div class="article-row--story__item article-row__status">
        <ArticleStatus status={page["article_status"]} updateStatus={(newStatus) => updateArticleStatus(page, newStatus, updatePage)} disabled={page.live || lockedStatus}/>
      </div>

    </article>
}




function ArticleList({allPages, updatePage, selectedArticleId, setSelectedArticleId, setActiveSidebar, isLoading}) {

  const rows = []
  for (const [id, page] of allPages) { // [id, page]
    rows.push(
      ArticleRow({updatePage: updatePage, page: page, selectedArticleId: selectedArticleId, setSelectedArticleId: setSelectedArticleId, setActiveSidebar: setActiveSidebar})
    )
  }

  if (rows.length == 0 && isLoading) return <div className="article-list"><Skeleton className={"article-list--skeleton"} height="4.5lh" width="100%" count={10}/></div>
  else if (rows.length == 0) return <div className="article-list">No articles found :(</div>

  return (
    <div className="article-list">
      {rows}
    </div>
  )
}



function QueryFilterPanel({query, setQuery, isLoading, setDeferLoading}) {

  const orderingRadio = [
    {label: 'Last modified', value: ORDER.LAST_MODIFIED},
    {label: 'Nearest deadline', value: ORDER.NEXT_DEADLINE}
  ]

  const viewRadio = [
    {label: 'List', value: ORDER.LAST_MODIFIED},
    {label: 'Calendar', value: ORDER.NEXT_DEADLINE}
  ]

  return <>
      <div className="query-panel">
        {/* <h4>OPTIONS</h4> */}
        <div className="query-grouping">
        {/* <LabelledToggle
          label={"."}
          buttonText={"Assigned to me"}
          state={query[QUERY_TYPE.AUTHOR]}
          setState={setOnlyUserFilter}
          disabled={isLoading}
        /> */}
        
         <SingleSelectDropdown 
          options={Object.values(statuses)}
          defaultState={[]}
          setState={(event) => setQuery({...query, [QUERY_TYPE.ARTICLE_STATUS]: event.value})}
          disabled={isLoading}
          isClearable={true}
          label={"STATUS"}
        />
        <SingleSelectDropdown 
          options={beatOptions}
          defaultState={[]}
          setState={(event) => setQuery({...query, [QUERY_TYPE.BEAT]: event.value})}
          disabled={isLoading}
          label={"BEAT"}
          isClearable={true}
        />
        <SingleSelectDropdown 
          options={authors}
          defaultState={[]}
          setState={(event) => setQuery({...query, [QUERY_TYPE.AUTHOR]: event.value})}
          disabled={isLoading}
          isClearable={true}
          label={"AUTHOR"}
        />
        <TextInput 
          label={"HEADLINE"}
          disabled={isLoading}
          onFocus={() => setDeferLoading(true)}
          onChange={(value) => setQuery({...query, [QUERY_TYPE.HEADLINE]: value})}
          onBlur={() => setDeferLoading(false)}
        />
        </div>
        {/* <h4>VIEW</h4> */}
        <div className="query-grouping">
        <SingleSelectDropdown 
          options={orderingRadio}
          defaultState={orderingRadio[0]}
          state={query[QUERY_TYPE.ORDER].label}
          setState={(event) => setQuery({...query, [QUERY_TYPE.ORDER]: event.value})}
          disabled={isLoading}
          label={"SORTING"}
        />
        <LabelledToggle
          label={"FILTER"}
          buttonText={"Include published"}
          state={query[QUERY_TYPE.INCLUDE_PUBLISHED]=="true"}
          setState={(event) => {setQuery({...query, [QUERY_TYPE.INCLUDE_PUBLISHED]: String(event)})}}
          disabled={isLoading}
        />
        {/* <SingleSelectDropdown 
          options={viewRadio}
          defaultState={viewRadio[0]}
          state={ordering.label}
          setState={(event) => setOrdering(event.value)}
          disabled={isLoading}
          label={"DISPLAY"}
        /> */}
        </div>
        {/* <button onClick={() => setQuery(DEFAULT_QUERY)}>Reset</button> */}
  </div>
  </>
}



/*
  query scema:
  { 
    QUERY_TYPE.AUTHOR: string (author name),
    QUERY_TYPE.STATUS: number (status number),
    QUERY_TYPE.ORDER: oneof ORDER,
    QUERY_TYPE.INCLUDE_PUBLISHED: boolean,
    QUERY_TYPE.BEAT: number (associated with beat)
    QUERY_TYPE.HEADLINE: string (partial headline query)
  }
*/

const DEFAULT_QUERY = {
    [QUERY_TYPE.ORDER]: ORDER.LAST_MODIFIED,
    [QUERY_TYPE.INCLUDE_PUBLISHED]: "false"
}

export default function StoryTable({updatePage, selectedArticleId, setSelectedArticleId, setActiveSidebar, clearPages, allPages, addPages}) {
  const [isLoading, setLoading] = useState(true);
  const [query, setQuery] = useState(DEFAULT_QUERY)
  const [deferLoading, setDeferLoading] = useState(false);


  return <><h1 className="story-table-title">{pageSection}</h1>
        <QueryFilterPanel 
          isLoading={isLoading}
          query={query}
          setQuery={setQuery}
          setDeferLoading={setDeferLoading}
          />
        <ArticleList allPages={allPages} 
          updatePage={updatePage}
          selectedArticleId={selectedArticleId}
          setSelectedArticleId={setSelectedArticleId}
          setActiveSidebar={setActiveSidebar}
          isLoading={isLoading}
          deferLoading={deferLoading}/>
        <MoreArticlesButton 
          addPages={addPages} 
          clearPages={clearPages}
          pkInPages={(pk) => allPages.get(pk) != undefined } 
          isLoading={isLoading}
          setLoading={setLoading}
          query={query}
          deferLoading={deferLoading}
          currentPages={allPages}
          updatePage={updatePage}
          />
        </>
}