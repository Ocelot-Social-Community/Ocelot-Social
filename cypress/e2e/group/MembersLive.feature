Feature: The members of a group, live
  As somebody looking at a group's members
  I want to see joins, leaves and role changes made elsewhere right away
  So that I do not act on a member list that is no longer true

  # #10483: every change is made through the real API as another user, as if in another
  # browser; the page that is open here is never reloaded.

  Background:
    Given the following "users" are in the database:
      | slug    | email               | password | id      | name    | termsAndConditionsAgreedVersion |
      | owner   | owner@example.org   | 1234     | owner   | Olivia  | 0.0.4                           |
      | visitor | visitor@example.org | 1234     | visitor | Vincent | 0.0.4                           |
    And the following "groups" are in the database:
      | id          | name        | slug        | template | ownerId | about             | description                                                  | actionRadius |
      | open-circle | Open Circle | open-circle | public   | owner   | Everybody welcome | A public group anybody may walk into, to see the list move. | regional     |

  Scenario: The group page shows who joins, changes role and leaves meanwhile
    Given I am logged in as "owner"
    When I navigate to page "/groups/open-circle/open-circle"
    Then the member list shows "owner" among "owner"
    And the member list does not show "visitor"
    When "visitor" joins the group "open-circle" elsewhere
    Then the member list shows "visitor" among "members"
    When "owner" makes "visitor" "admin" of the group "open-circle" elsewhere
    Then the member list shows "visitor" among "admin"
    When "visitor" leaves the group "open-circle" elsewhere
    Then the member list does not show "visitor"

  Scenario: The member management shows who joins and a role somebody else gave
    Given I am logged in as "owner"
    When I navigate to page "/groups/edit/open-circle/members"
    Then the member management does not list "visitor"
    When "visitor" joins the group "open-circle" elsewhere
    Then the role picker of "visitor" shows "usual"
    When "owner" makes "visitor" "admin" of the group "open-circle" elsewhere
    Then the role picker of "visitor" shows "admin"
