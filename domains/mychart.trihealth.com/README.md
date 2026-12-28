# mychart.trihealth.com

| tool | description |
|------|-------------|
| `choose_message_topic` | Choose one supported messaging topic from get_message_composer in the open new-message window. |
| `draft_message` | Fill a blank plain-text message or reply in the current MyChart editor for manual review, never press Send. |
| `get_appointment_details` | Read all displayed lines on one visit card from list_appointments, including location, instructions and check-in status when shown. |
| `get_billing_summary` | Read visible billing card labels and amounts due as displayed, without opening account details or payment flows. |
| `get_dashboard` | Read visible MyChart home feed notifications and reminders without following their links. |
| `get_message_composer` | Inspect the current MyChart topic menu, consent step or open new-message or reply editor without changing it. |
| `get_message_thread` | Read the open conversation in page order, including rendered message text and attachment labels, without downloading files or replying. |
| `get_page_context` | Identify the current TriHealth MyChart page, sign-in step, supported destinations and next read. |
| `get_scheduling_context` | Inspect the active scheduling step, completed selections, direct provider or visit choices, search filters and relevant actions. |
| `get_test_result` | Read the open test result, preserving rendered values, ranges and provider comments as text. |
| `get_visit_summary` | Read the visit heading, displayed date information and reason for visit from the open After Visit Summary. |
| `list_appointments` | List loaded upcoming and past visit cards on the Visits page. |
| `list_available_slots` | Read a page of loaded times without loading more or selecting a time. |
| `list_medications` | Read rendered medication cards, directions and displayed prescription details without requesting refills. |
| `list_messages` | List the loaded conversations in the current MyChart folder without opening them. |
| `list_test_results` | List loaded test results in the current view. |
| `load_more_slots` | Request the next batch using Show more appointment times or by scrolling to the bottom once. |
| `login` | Schedule a single click on the active MyChart login step after secure vault fill. |
| `navigate_to_page` | Schedule navigation in a signed-in tab to dashboard, messages, appointments, scheduling, visit_summary, test_results, medications or billing. |
| `open_message` | Schedule opening one conversation from list_messages on the current page. |
| `open_test_result` | Schedule opening one test result from list_test_results on the current page. |
| `preview_appointment` | Read the selected appointment, including displayed cost, timing, hold notice, comments and visible instructions. |
| `preview_message` | Review a completed plain-text reply or routed customer service message before sending. |
| `release_slot` | Use Edit time selection to leave an unsubmitted review and return to availability. |
| `request_email_code` | Request one MyChart verification email at the method picker without choosing SMS or resending. |
| `schedule_appointment` | Schedule one press of Schedule it for an explicitly approved preview_appointment. |
| `select_scheduling_option` | Choose one provider, visit type or location from the current get_scheduling_context step. |
| `select_slot` | Select a current list_available_slots reference once to reach review. |
| `send_message` | Schedule one press of Send for the exact plain-text message or reply approved by the user after preview_message. |
| `set_appointment_comments` | Fill the blank required visit comment on the current review page. |
| `set_availability_filters` | Change exactly one time search filter. |
| `start_message` | Open the new-message menu from Messages or the reply editor on the current conversation without entering text or sending. |
| `submit_verification_code` | Enter a six-digit MyChart verification code and schedule verification once with Remember Me off. |
